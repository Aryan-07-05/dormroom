"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Copy,
  Globe2,
  Loader2,
  MessageSquareLock,
  MessageSquareText,
  Plus,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Users,
  X,
} from "lucide-react";
import {
  useMatchmakingSocket,
  type FriendAcceptedEventPayload,
} from "@/hooks/useMatchmakingSocket";
import { createClient } from "@/lib/supabase/client";
import type {
  AccountType,
  AppRuntimeSettings,
  CrossCollegeRegion,
  FriendshipRecord,
  GroupChatMessageRecord,
  GroupChatSummary,
  MatchScope,
  Profile,
  VaultMessage,
} from "@/types/database";
import { DormRoomHeader } from "@/components/layout/DormRoomHeader";
import {
  CreateGroupChatModal,
  JoinGroupChatModal,
} from "@/components/group-chats/GroupChatModals";
import { LiveHangoutRoom } from "@/components/lobby/LiveHangoutRoom";

interface ChatLayoutProps {
  profile: Profile;
  friendships: FriendshipRecord[];
  onlineCount: number;
  initialRuntimeSettings?: AppRuntimeSettings;
  initialGroupId?: string | null;
  initialInviteCode?: string | null;
}

interface RealGroupMember {
  id: string;
  full_name: string;
  username: string;
  account_type: AccountType;
  university_name: string | null;
  is_verified: boolean;
  is_online: boolean;
}

type ActiveTarget =
  | { kind: "group"; id: string }
  | { kind: "dm"; friendshipId: string }
  | null;

const QUICK_EMOJIS = ["👋", "🔥", "😂", "☕", "🎉", "💻"] as const;

export function ChatLayout({
  profile,
  friendships: initialFriendships,
  onlineCount: initialOnlineCount,
  initialRuntimeSettings,
  initialGroupId = null,
  initialInviteCode = null,
}: ChatLayoutProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const isOpenGuest = profile.account_type === "OPEN_GUEST";

  const [friendships, setFriendships] =
    useState<FriendshipRecord[]>(initialFriendships);
  const [activeTarget, setActiveTarget] = useState<ActiveTarget>(
    initialGroupId ? { kind: "group", id: initialGroupId } : null
  );

  // Text-only matchmaking scope state
  const [scope, setScope] = useState<MatchScope>(
    isOpenGuest ? "OPEN_LOUNGE" : "MY_CAMPUS"
  );
  const [crossCollegeRegion, setCrossCollegeRegion] =
    useState<CrossCollegeRegion>("GLOBAL");
  const [searchSeconds, setSearchSeconds] = useState(0);

  // Real Supabase Friend Group Chats state
  const [groupChats, setGroupChats] = useState<GroupChatSummary[]>([]);
  const [groupMessages, setGroupMessages] = useState<GroupChatMessageRecord[]>(
    []
  );
  const [groupMembers, setGroupMembers] = useState<RealGroupMember[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedInviteCode, setCopiedInviteCode] = useState(false);

  // Real Direct Messages (Friend Vaults) state
  const [dmMessages, setDmMessages] = useState<VaultMessage[]>([]);
  const [dmSignedUrls, setDmSignedUrls] = useState<Record<string, string>>({});

  // Modals
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [isJoinGroupOpen, setIsJoinGroupOpen] = useState(
    Boolean(initialInviteCode)
  );

  const [draft, setDraft] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const upsertFriendship = useCallback((incoming: FriendshipRecord) => {
    setFriendships((prev) => {
      const idx = prev.findIndex((item) => item.id === incoming.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = incoming;
        return next;
      }
      return [incoming, ...prev];
    });
  }, []);

  const handleFriendAcceptedEvent = useCallback(
    (payload: FriendAcceptedEventPayload) => {
      setFriendships((prev) => {
        const exists = prev.some((item) => item.id === payload.friendshipId);
        if (exists) {
          return prev.map((item) =>
            item.id === payload.friendshipId
              ? { ...item, status: "ACCEPTED" }
              : item
          );
        }
        if (!payload.peer) return prev;
        const created: FriendshipRecord = {
          id: payload.friendshipId,
          requester_id: payload.requesterId,
          addressee_id: payload.addresseeId,
          status: "ACCEPTED",
          created_at: payload.createdAt ?? new Date().toISOString(),
          peer: payload.peer,
        };
        return [created, ...prev];
      });
    },
    []
  );

  const handleForceDisconnect = useCallback(() => {
    router.push("/?error=account_restricted");
    router.refresh();
  }, [router]);

  const {
    socket,
    isConnected,
    connectionError,
    onlineCount,
    onlineUserIds,
    runtimeSettings,
    queueState,
    activeRoom,
    messages: roomMessages,
    partnerLeftReason,
    roomFriendState,
    incomingRoomFriendshipId,
    joinQueue,
    cancelQueue,
    sendMessage: sendMatchMessage,
    sendFriendRequest,
    acceptFriendRequest,
    skipMatch,
    leaveRoom,
  } = useMatchmakingSocket({
    initialOnlineCount,
    initialRuntimeSettings,
    existingFriendships: friendships,
    onFriendRequestSent: upsertFriendship,
    onFriendRequestReceived: upsertFriendship,
    onFriendRequestAccepted: handleFriendAcceptedEvent,
    onForceDisconnect: handleForceDisconnect,
  });

  useEffect(() => {
    if (queueState !== "searching") {
      setSearchSeconds(0);
      return;
    }
    setSearchSeconds(0);
    const interval = window.setInterval(() => {
      setSearchSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [queueState]);

  const onlineUserSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  const acceptedFriends = useMemo(
    () => friendships.filter((f) => f.status === "ACCEPTED"),
    [friendships]
  );

  const upsertGroupChat = useCallback((group: GroupChatSummary) => {
    setGroupChats((prev) => {
      const idx = prev.findIndex((g) => g.id === group.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = group;
        return next;
      }
      return [group, ...prev];
    });
  }, []);

  // Load user's real group chats on mount
  useEffect(() => {
    let active = true;
    async function loadGroups() {
      try {
        const res = await fetch("/api/group-chats", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { groupChats?: GroupChatSummary[] };
        if (active && Array.isArray(data.groupChats)) {
          setGroupChats(data.groupChats);
        }
      } catch {
        // Ignore if table not migrated yet
      }
    }
    void loadGroups();
    return () => {
      active = false;
    };
  }, []);

  const fetchGroupMessages = useCallback(async (groupId: string) => {
    setChatError(null);
    try {
      const res = await fetch(`/api/group-chats/${groupId}/messages`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        messages?: GroupChatMessageRecord[];
        members?: RealGroupMember[];
        error?: string;
      };
      if (!res.ok) {
        setChatError(data.error || "Unable to load group chat messages.");
        return;
      }
      if (Array.isArray(data.messages)) {
        setGroupMessages(data.messages);
      }
      if (Array.isArray(data.members)) {
        setGroupMembers(data.members);
      }
    } catch {
      setChatError("Could not reach server for group messages.");
    }
  }, []);

  const resolveDmMediaUrl = useCallback(
    async (mediaPath: string) => {
      if (!mediaPath || mediaPath.startsWith("http")) return;
      const { data, error } = await supabase.storage
        .from("friend-vault-media")
        .createSignedUrl(mediaPath, 3600);
      if (!error && data?.signedUrl) {
        setDmSignedUrls((prev) => ({ ...prev, [mediaPath]: data.signedUrl }));
      }
    },
    [supabase]
  );

  // Load messages + subscribe to Supabase Realtime when viewing a Group Chat OR Friend DM
  useEffect(() => {
    if (!activeTarget) {
      setGroupMessages([]);
      setGroupMembers([]);
      setDmMessages([]);
      setChatError(null);
      return;
    }

    if (activeTarget.kind === "group") {
      const groupId = activeTarget.id;
      let mounted = true;
      setIsLoadingMessages(true);
      setDmMessages([]);

      void fetchGroupMessages(groupId).finally(() => {
        if (mounted) setIsLoadingMessages(false);
      });

      const channel = supabase
        .channel(`group_chat_${groupId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "group_chat_messages",
            filter: `group_id=eq.${groupId}`,
          },
          () => {
            void fetchGroupMessages(groupId);
          }
        )
        .subscribe();

      const pollInterval = window.setInterval(() => {
        void fetchGroupMessages(groupId);
      }, 8000);

      return () => {
        mounted = false;
        window.clearInterval(pollInterval);
        void supabase.removeChannel(channel);
      };
    }

    // Direct Message (Friend Vault) conversation
    const friendshipId = activeTarget.friendshipId;
    let mounted = true;
    setIsLoadingMessages(true);
    setChatError(null);
    setGroupMessages([]);
    setGroupMembers([]);

    async function loadDmMessages() {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("friendship_id", friendshipId)
        .order("created_at", { ascending: true });

      if (!mounted) return;
      setIsLoadingMessages(false);

      if (error) {
        setChatError(error.message);
        return;
      }

      const loaded = (data ?? []) as VaultMessage[];
      setDmMessages(loaded);
      loaded.forEach((m) => {
        if (m.media_url) {
          void resolveDmMediaUrl(m.media_url);
        }
      });
    }

    void loadDmMessages();

    const dmChannel = supabase
      .channel(`chat_dm_${friendshipId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `friendship_id=eq.${friendshipId}`,
        },
        (payload) => {
          const inserted = payload.new as VaultMessage;
          setDmMessages((prev) => {
            if (prev.some((m) => m.id === inserted.id)) return prev;
            return [...prev, inserted];
          });
          if (inserted.media_url) {
            void resolveDmMediaUrl(inserted.media_url);
          }
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      void supabase.removeChannel(dmChannel);
    };
  }, [activeTarget, fetchGroupMessages, resolveDmMediaUrl, supabase]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [groupMessages.length, dmMessages.length, activeTarget]);

  const activeGroup =
    activeTarget?.kind === "group"
      ? groupChats.find((g) => g.id === activeTarget.id) ?? null
      : null;

  const activeFriendship =
    activeTarget?.kind === "dm"
      ? acceptedFriends.find((f) => f.id === activeTarget.friendshipId) ?? null
      : null;

  const filteredGroupMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return groupMessages;
    return groupMessages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        (m.sender?.full_name ?? "").toLowerCase().includes(q)
    );
  }, [groupMessages, searchTerm]);

  const filteredDmMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return dmMessages;
    return dmMessages.filter((m) =>
      (m.content ?? "").toLowerCase().includes(q)
    );
  }, [dmMessages, searchTerm]);

  const isSelectedScopeDisabled =
    (scope === "OPEN_LOUNGE" && !runtimeSettings.open_lounge_enabled) ||
    (scope !== "OPEN_LOUNGE" && !runtimeSettings.student_lounge_enabled);

  const handleSelectSidebarConversation = (target: ActiveTarget) => {
    if (queueState === "searching") {
      cancelQueue();
    } else if (queueState === "matched") {
      leaveRoom();
    }
    setActiveTarget(target);
  };

  const handleSendMessage = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeTarget) return;
    const trimmed = draft.trim();
    if (!trimmed) return;

    setIsSendingMessage(true);
    setChatError(null);

    try {
      if (activeTarget.kind === "group") {
        const res = await fetch(
          `/api/group-chats/${activeTarget.id}/messages`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ body: trimmed }),
          }
        );
        const data = (await res.json()) as {
          message?: GroupChatMessageRecord;
          error?: string;
        };
        if (!res.ok || !data.message) {
          setChatError(data.error || "Failed to send message.");
          return;
        }
        setGroupMessages((prev) => {
          if (prev.some((m) => m.id === data.message!.id)) return prev;
          return [...prev, data.message!];
        });
        setDraft("");
        setShowEmojiPicker(false);
        return;
      }

      const { data: inserted, error } = await supabase
        .from("messages")
        .insert({
          friendship_id: activeTarget.friendshipId,
          sender_id: profile.id,
          content: trimmed,
          media_url: null,
          media_type: null,
        })
        .select("*")
        .single();

      if (error || !inserted) {
        setChatError(error?.message || "Failed to send message.");
        return;
      }

      const record = inserted as VaultMessage;
      setDmMessages((prev) => {
        if (prev.some((m) => m.id === record.id)) return prev;
        return [...prev, record];
      });
      setDraft("");
      setShowEmojiPicker(false);
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleCopyGroupInvite = async () => {
    if (!activeGroup) return;
    try {
      const url = `${window.location.origin}/chat?invite=${activeGroup.invite_code}`;
      await navigator.clipboard.writeText(url);
      setCopiedInviteCode(true);
      setTimeout(() => setCopiedInviteCode(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const hasConversationSelected = Boolean(activeGroup || activeFriendship);
  const isInRandomTextMatch =
    !hasConversationSelected && queueState === "matched" && Boolean(activeRoom);

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col">
      <DormRoomHeader
        profile={profile}
        onlineCount={onlineCount}
        isSocketConnected={isConnected}
        modeLabel="Text-Only Chat"
        onBeforeSignOut={leaveRoom}
      />

      <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-4 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Left Sidebar: Real Group Chats & Real Accepted Friends Only */}
        <aside className="flex flex-col justify-between rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-4 backdrop-blur-xl lg:col-span-3">
          <div className="space-y-6">
            {/* Joined Friend Group Chats */}
            <div>
              <div className="mb-2.5 flex items-center justify-between px-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Group Chats
                </p>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsJoinGroupOpen(true)}
                    title="Join with invite code"
                    className="rounded-lg border border-white/[0.08] bg-white/[0.04] p-1 text-slate-300 hover:border-violet-400/40 hover:text-white"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreateGroupOpen(true)}
                    title="Create Group Chat"
                    className="rounded-lg border border-violet-400/30 bg-violet-500/15 p-1 text-violet-200 hover:bg-violet-500/25"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {groupChats.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.02] p-3 text-[11px] text-slate-400">
                  No group chats yet. Create one or join via invite code.
                </div>
              ) : (
                <div className="space-y-1">
                  {groupChats.map((group) => {
                    const active =
                      activeTarget?.kind === "group" &&
                      activeTarget.id === group.id;
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() =>
                          handleSelectSidebarConversation({
                            kind: "group",
                            id: group.id,
                          })
                        }
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                          active
                            ? "border border-violet-400/35 bg-violet-500/20 text-white"
                            : "text-slate-300 hover:bg-white/[0.04] hover:text-white"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Users
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? "text-violet-300" : "text-slate-500"
                            }`}
                          />
                          <span className="truncate">{group.name}</span>
                        </span>
                        <span className="ml-2 shrink-0 rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-400">
                          {group.member_count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Direct Messages (Strictly ACCEPTED Friendships) */}
            <div>
              <div className="mb-2.5 flex items-center justify-between px-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Direct Messages
                </p>
                {acceptedFriends.length > 0 && (
                  <span className="text-[10px] text-slate-500">
                    {acceptedFriends.length}
                  </span>
                )}
              </div>

              {acceptedFriends.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-400">
                  No friends yet — add someone after a match to chat.
                </p>
              ) : (
                <div className="space-y-1">
                  {acceptedFriends.map((friend) => {
                    const active =
                      activeTarget?.kind === "dm" &&
                      activeTarget.friendshipId === friend.id;
                    const isLive =
                      onlineUserSet.has(friend.peer.id) || friend.peer.is_online;
                    return (
                      <button
                        key={friend.id}
                        type="button"
                        onClick={() =>
                          handleSelectSidebarConversation({
                            kind: "dm",
                            friendshipId: friend.id,
                          })
                        }
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                          active
                            ? "border border-violet-400/35 bg-violet-500/20 text-white"
                            : "text-slate-300 hover:bg-white/[0.04] hover:text-white"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              isLive ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          <span className="truncate">
                            {friend.peer.full_name}
                          </span>
                        </span>
                        <MessageSquareLock
                          className={`h-3 w-3 shrink-0 ${
                            active ? "text-violet-300" : "text-slate-500"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Center: Active Text-Only Match OR Friend/Group Chat OR Minimal Text-Only Match Launcher */}
        <main
          className={`flex min-h-[560px] flex-col overflow-hidden rounded-3xl border border-white/[0.07] bg-[#131126]/80 backdrop-blur-xl ${
            hasConversationSelected ? "lg:col-span-6" : "lg:col-span-9"
          }`}
        >
          {isInRandomTextMatch && activeRoom ? (
            <div className="p-4 sm:p-5">
              <LiveHangoutRoom
                socket={socket}
                currentUserId={profile.id}
                room={{ ...activeRoom, modality: "text" }}
                messages={roomMessages}
                partnerLeftReason={partnerLeftReason}
                roomFriendState={roomFriendState}
                incomingFriendshipId={incomingRoomFriendshipId}
                videoUnlockEnabled={false}
                groupChats={groupChats}
                onGroupChatJoined={upsertGroupChat}
                onGroupChatCreated={upsertGroupChat}
                onSendMessage={sendMatchMessage}
                onSendFriendRequest={sendFriendRequest}
                onAcceptFriendRequest={acceptFriendRequest}
                onSkipMatch={() => skipMatch(scope, crossCollegeRegion, "text")}
                onEndSession={leaveRoom}
              />
            </div>
          ) : !hasConversationSelected ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center sm:p-10">
              {connectionError && (
                <div className="mb-5 w-full max-w-md rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                  {connectionError}
                </div>
              )}

              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-400/25 bg-indigo-500/10 text-indigo-300 shadow-[0_0_24px_-6px_rgba(99,102,241,0.45)]">
                {queueState === "searching" ? (
                  <Radio className="h-6 w-6 animate-pulse text-violet-300" />
                ) : (
                  <MessageSquareText className="h-6 w-6" />
                )}
              </div>

              <h1 className="text-xl font-bold tracking-tight text-white">
                {queueState === "searching"
                  ? "Finding a Text-Only Match..."
                  : "Text-Only Chat"}
              </h1>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                Match and message without turning on your mic or camera.
              </p>

              {/* Compact Segmented Scope Selector */}
              <div className="mt-6 w-full max-w-lg rounded-2xl border border-white/[0.07] bg-[#0B0A16]/75 p-1.5">
                <div
                  className="grid grid-cols-1 gap-1.5 sm:grid-cols-3"
                  role="tablist"
                  aria-label="Text-only matching scope"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={scope === "MY_CAMPUS"}
                    disabled={queueState === "searching" || isOpenGuest}
                    title={
                      isOpenGuest
                        ? "Verified college email required for campus-only rooms"
                        : undefined
                    }
                    onClick={() => setScope("MY_CAMPUS")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      scope === "MY_CAMPUS"
                        ? "border border-indigo-400/35 bg-[#1D1B38] text-white shadow-glow"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                    }`}
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    <span>My Campus Only</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={scope === "CROSS_COLLEGE"}
                    disabled={queueState === "searching" || isOpenGuest}
                    title={
                      isOpenGuest
                        ? "Verified college email required for verified cross-college rooms"
                        : undefined
                    }
                    onClick={() => setScope("CROSS_COLLEGE")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      scope === "CROSS_COLLEGE"
                        ? "border border-emerald-400/35 bg-[#16292B] text-emerald-200"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                    }`}
                  >
                    <Globe2 className="h-3.5 w-3.5" />
                    <span>Cross-College</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={scope === "OPEN_LOUNGE"}
                    disabled={queueState === "searching"}
                    onClick={() => setScope("OPEN_LOUNGE")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                      scope === "OPEN_LOUNGE"
                        ? "border border-violet-400/35 bg-[#201B3B] text-white"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>Open Lounge</span>
                  </button>
                </div>

                {scope === "CROSS_COLLEGE" && (
                  <div className="mt-1.5 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-1.5">
                    <span className="text-[11px] text-slate-400">Region</span>
                    <div className="inline-flex rounded-lg border border-white/[0.07] bg-[#0B0A16] p-0.5">
                      <button
                        type="button"
                        disabled={queueState === "searching"}
                        onClick={() => setCrossCollegeRegion("CITY")}
                        className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold transition ${
                          crossCollegeRegion === "CITY"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        City ({profile.city})
                      </button>
                      <button
                        type="button"
                        disabled={queueState === "searching"}
                        onClick={() => setCrossCollegeRegion("GLOBAL")}
                        className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold transition ${
                          crossCollegeRegion === "GLOBAL"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        Global
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-5 w-full max-w-xs">
                {isSelectedScopeDisabled ? (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-200">
                    {scope === "OPEN_LOUNGE"
                      ? "Open Lounge matchmaking is temporarily paused by moderation."
                      : "Student Lounge matchmaking is temporarily paused by moderation."}
                  </div>
                ) : queueState === "searching" ? (
                  <button
                    type="button"
                    onClick={cancelQueue}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-5 py-3 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                  >
                    <X className="h-4 w-4" />
                    <span>
                      Cancel ({Math.floor(searchSeconds / 60)}:
                      {(searchSeconds % 60).toString().padStart(2, "0")})
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => joinQueue(scope, crossCollegeRegion, "text")}
                    className="uiverse-glow-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-6 py-3 text-sm font-bold text-white"
                  >
                    <MessageSquareText className="h-4 w-4" />
                    <span>Start Text-Only Match</span>
                  </button>
                )}
              </div>

              <p className="mt-4 text-[11px] text-slate-500">
                Or pick a friend or group chat from the left.
              </p>
            </div>
          ) : (
            <>
              {/* Conversation Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveTarget(null)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-violet-400/35 hover:text-white"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    <span>Back to Text Match</span>
                  </button>

                  {activeGroup ? (
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 shrink-0 text-violet-300" />
                        <h1 className="truncate text-sm font-bold text-white">
                          {activeGroup.name}
                        </h1>
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          {activeGroup.member_count} member
                          {activeGroup.member_count === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                        <span>
                          Invite:{" "}
                          <strong className="font-mono text-slate-200">
                            {activeGroup.invite_code}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyGroupInvite()}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-violet-200 hover:bg-white/10"
                        >
                          {copiedInviteCode ? (
                            <Check className="h-2.5 w-2.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-2.5 w-2.5" />
                          )}
                          {copiedInviteCode ? "Copied" : "Copy Invite"}
                        </button>
                      </div>
                    </div>
                  ) : activeFriendship ? (
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            onlineUserSet.has(activeFriendship.peer.id) ||
                            activeFriendship.peer.is_online
                              ? "bg-emerald-400"
                              : "bg-slate-500"
                          }`}
                        />
                        <h1 className="truncate text-sm font-bold text-white">
                          {activeFriendship.peer.full_name}
                        </h1>
                        {activeFriendship.peer.is_verified &&
                        activeFriendship.peer.account_type !== "OPEN_GUEST" &&
                        activeFriendship.peer.university_name ? (
                          <span className="hidden items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 sm:inline-flex">
                            <ShieldCheck className="h-3 w-3" />
                            {activeFriendship.peer.university_name}
                          </span>
                        ) : (
                          <span className="hidden items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-200 sm:inline-flex">
                            <Globe2 className="h-3 w-3" />
                            Open Lounge
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        @{activeFriendship.peer.username}
                      </p>
                    </div>
                  ) : null}
                </div>

                <div className="relative w-full sm:w-44">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filter chat..."
                    className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>
              </div>

              {chatError && (
                <div className="mx-5 mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {chatError}
                </div>
              )}

              {/* Message Feed */}
              <div className="flex-1 space-y-3.5 overflow-y-auto p-5">
                {isLoadingMessages ? (
                  <div className="flex h-48 items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-violet-400" />
                  </div>
                ) : activeTarget?.kind === "group" ? (
                  filteredGroupMessages.length === 0 ? (
                    <div className="flex h-48 flex-col items-center justify-center text-center">
                      <Users className="mb-2 h-7 w-7 text-violet-400/70" />
                      <p className="text-xs font-semibold text-white">
                        {activeGroup?.name ?? "Group Chat"}
                      </p>
                      <p className="mt-1 max-w-xs text-[11px] text-slate-400">
                        Say hi to start chatting with this group.
                      </p>
                    </div>
                  ) : (
                    filteredGroupMessages.map((msg) => {
                      const senderName =
                        msg.sender?.full_name || "DormRoom Member";
                      const badge =
                        msg.sender?.is_verified &&
                        msg.sender?.account_type !== "OPEN_GUEST" &&
                        msg.sender?.university_name
                          ? msg.sender.university_name
                          : "Open Lounge";
                      return (
                        <div
                          key={msg.id}
                          className="flex items-start gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5"
                        >
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500/70 to-violet-500/70 text-xs font-bold text-white">
                            {senderName.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-white">
                                {senderName}
                              </span>
                              <span className="rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                                {badge}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {new Date(msg.created_at).toLocaleTimeString(
                                  [],
                                  {
                                    hour: "numeric",
                                    minute: "2-digit",
                                  }
                                )}
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed text-slate-200">
                              {msg.body}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )
                ) : filteredDmMessages.length === 0 ? (
                  <div className="flex h-48 flex-col items-center justify-center text-center">
                    <MessageSquareLock className="mb-2 h-7 w-7 text-indigo-400/70" />
                    <p className="text-xs font-semibold text-white">
                      {activeFriendship?.peer.full_name}
                    </p>
                    <p className="mt-1 max-w-xs text-[11px] text-slate-400">
                      Say hi to start chatting.
                    </p>
                  </div>
                ) : (
                  filteredDmMessages.map((msg) => {
                    const isMe = msg.sender_id === profile.id;
                    const resolvedUrl = msg.media_url
                      ? dmSignedUrls[msg.media_url]
                      : null;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isMe ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`max-w-[78%] space-y-2 rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                            isMe
                              ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white"
                              : "border border-white/[0.08] bg-white/[0.05] text-slate-100"
                          }`}
                        >
                          {resolvedUrl && msg.media_type === "IMAGE" && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={resolvedUrl}
                              alt="Shared attachment"
                              className="max-h-56 rounded-xl object-cover"
                            />
                          )}
                          {resolvedUrl && msg.media_type === "VIDEO" && (
                            <video
                              src={resolvedUrl}
                              controls
                              playsInline
                              className="max-h-56 rounded-xl"
                            />
                          )}
                          {msg.content && <p>{msg.content}</p>}
                          <p
                            className={`text-[10px] ${
                              isMe ? "text-indigo-100/80" : "text-slate-400"
                            }`}
                          >
                            {new Date(msg.created_at).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Bottom Frosted Chat Input Bar */}
              <div className="relative border-t border-white/[0.07] bg-black/30 p-3.5">
                {showEmojiPicker && (
                  <div className="absolute bottom-16 left-4 flex items-center gap-1.5 rounded-2xl border border-white/15 bg-[#16142C]/95 p-2 shadow-2xl backdrop-blur-xl">
                    {QUICK_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          setDraft((prev) => `${prev}${emoji}`);
                          setShowEmojiPicker(false);
                        }}
                        className="rounded-lg p-1.5 text-base hover:bg-white/10"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleSendMessage(e)}
                  className="flex items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((prev) => !prev)}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.04] p-2.5 text-slate-300 hover:border-violet-400/40 hover:text-white"
                    title="Insert emoji"
                  >
                    <Smile className="h-4 w-4" />
                  </button>

                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      activeGroup
                        ? `Message ${activeGroup.name}...`
                        : activeFriendship
                        ? `Message ${activeFriendship.peer.full_name.split(" ")[0]}...`
                        : "Write a message..."
                    }
                    maxLength={1000}
                    className="flex-1 rounded-xl border border-white/[0.08] bg-white/[0.05] px-4 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />

                  <button
                    type="submit"
                    disabled={isSendingMessage || !draft.trim()}
                    className="uiverse-glow-btn inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {isSendingMessage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </main>

        {/* Right Sidebar: Only Real Selected Group Members OR Selected Friend Status */}
        {hasConversationSelected && (
          <aside className="flex flex-col gap-4 rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-4 backdrop-blur-xl lg:col-span-3">
            {activeGroup ? (
              <div>
                <h2 className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Users className="h-3.5 w-3.5 text-violet-300" />
                  Members &mdash;{" "}
                  {groupMembers.length || activeGroup.member_count}
                </h2>
                {groupMembers.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Loading real member list...
                  </p>
                ) : (
                  <div className="space-y-2">
                    {groupMembers.map((member) => {
                      const live =
                        onlineUserSet.has(member.id) || member.is_online;
                      return (
                        <div
                          key={member.id}
                          className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                live ? "bg-emerald-400" : "bg-slate-600"
                              }`}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-white">
                                {member.full_name}
                              </p>
                              <p className="truncate text-[10px] text-slate-400">
                                @{member.username}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : activeFriendship ? (
              <div className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Friend Profile
                </h2>
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                  <div className="flex items-center gap-3">
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500/40 to-violet-500/40 text-xs font-bold text-white">
                      {activeFriendship.peer.full_name.slice(0, 2).toUpperCase()}
                      <span
                        className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#131126] ${
                          onlineUserSet.has(activeFriendship.peer.id) ||
                          activeFriendship.peer.is_online
                            ? "bg-emerald-400"
                            : "bg-slate-600"
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {activeFriendship.peer.full_name}
                      </p>
                      <p className="truncate text-xs text-slate-400">
                        @{activeFriendship.peer.username}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5 border-t border-white/[0.07] pt-3 text-xs text-slate-300">
                    <p>
                      Status:{" "}
                      <span
                        className={
                          onlineUserSet.has(activeFriendship.peer.id) ||
                          activeFriendship.peer.is_online
                            ? "font-semibold text-emerald-300"
                            : "text-slate-400"
                        }
                      >
                        {onlineUserSet.has(activeFriendship.peer.id) ||
                        activeFriendship.peer.is_online
                          ? "Online"
                          : "Offline"}
                      </span>
                    </p>
                    <p>
                      Network:{" "}
                      {activeFriendship.peer.is_verified &&
                      activeFriendship.peer.account_type !== "OPEN_GUEST" &&
                      activeFriendship.peer.university_name
                        ? activeFriendship.peer.university_name
                        : "Open Lounge"}
                    </p>
                  </div>
                </div>
              </div>
            ) : null}
          </aside>
        )}
      </div>

      <CreateGroupChatModal
        isOpen={isCreateGroupOpen}
        acceptedFriends={acceptedFriends}
        onClose={() => setIsCreateGroupOpen(false)}
        onCreated={(group) => {
          upsertGroupChat(group);
          handleSelectSidebarConversation({ kind: "group", id: group.id });
        }}
      />

      <JoinGroupChatModal
        isOpen={isJoinGroupOpen}
        initialInviteCode={initialInviteCode ?? ""}
        onClose={() => setIsJoinGroupOpen(false)}
        onJoined={(group) => {
          upsertGroupChat(group);
          handleSelectSidebarConversation({ kind: "group", id: group.id });
        }}
      />
    </div>
  );
}
