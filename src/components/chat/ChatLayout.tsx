"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Copy,
  FileText,
  Hash,
  Loader2,
  MessageSquareLock,
  Paperclip,
  Pin,
  Plus,
  Search,
  Send,
  Smile,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  FriendshipRecord,
  GroupChatMessageRecord,
  GroupChatSummary,
  Profile,
} from "@/types/database";
import { DormRoomHeader } from "@/components/layout/DormRoomHeader";
import {
  CreateGroupChatModal,
  JoinGroupChatModal,
} from "@/components/group-chats/GroupChatModals";

interface ChatLayoutProps {
  profile: Profile;
  friendships: FriendshipRecord[];
  onlineCount: number;
  initialGroupId?: string | null;
  initialInviteCode?: string | null;
}

interface ChannelMessage {
  id: string;
  senderName: string;
  senderRole: string;
  initials: string;
  timestamp: string;
  text: string;
  attachment?: {
    title: string;
    subtitle: string;
  };
  reactions: Array<{ emoji: string; count: number; reacted?: boolean }>;
}

const CHANNELS = [
  {
    id: "general-lounge",
    name: "general-lounge",
    topic: "Spontaneous campus updates, coffee runs & chill talk",
  },
  {
    id: "cs-101-study",
    name: "cs-101-study",
    topic: "Algorithms, lab help & late-night exam prep",
  },
  {
    id: "dorm-music",
    name: "dorm-music",
    topic: "Share demos, playlists & jam session times",
  },
  {
    id: "gaming-corner",
    name: "gaming-corner",
    topic: "Squad up for late-night lobbies & campus tournaments",
  },
  {
    id: "marketplace",
    name: "marketplace",
    topic: "Textbooks, desk lamps, mini-fridges & sublets",
  },
] as const;

const INITIAL_MESSAGES: Record<string, ChannelMessage[]> = {
  "general-lounge": [
    {
      id: "m1",
      senderName: "Maya Lin",
      senderRole: "Bio Soph",
      initials: "ML",
      timestamp: "7:42 PM",
      text: "Anyone heading to West Hall Trivia at 8? We still need one more person for history/music rounds!",
      reactions: [
        { emoji: "🔥", count: 6 },
        { emoji: "🙋", count: 3 },
      ],
    },
    {
      id: "m2",
      senderName: "Leo Vance",
      senderRole: "Music Lead",
      initials: "LV",
      timestamp: "7:45 PM",
      text: "Just dropped the acoustic setlist for tonight's Dorm Room Jam Session. Feel free to add requests!",
      attachment: {
        title: "Dorm_Jam_Setlist_Fall.pdf",
        subtitle: "Pinned Music Sheet • 420 KB",
      },
      reactions: [{ emoji: "🎸", count: 8 }],
    },
  ],
  "cs-101-study": [
    {
      id: "cs1",
      senderName: "Priya Nair",
      senderRole: "CS TA",
      initials: "PN",
      timestamp: "8:05 PM",
      text: "Uploaded the dynamic programming cheat sheet before Friday's lab quiz.",
      attachment: {
        title: "DP_Patterns_Summary.pdf",
        subtitle: "Study Resource • 1.1 MB",
      },
      reactions: [
        { emoji: "🙏", count: 14 },
        { emoji: "💻", count: 5 },
      ],
    },
  ],
  "dorm-music": [
    {
      id: "dm1",
      senderName: "Elena Cruz",
      senderRole: "Host",
      initials: "EC",
      timestamp: "6:50 PM",
      text: "Open Mic signups are open! Acoustic or synth sets up to 5 mins.",
      reactions: [{ emoji: "🎤", count: 7 }],
    },
  ],
  "gaming-corner": [
    {
      id: "gc1",
      senderName: "Kai Patel",
      senderRole: "Mod",
      initials: "KP",
      timestamp: "9:10 PM",
      text: "Need 2 for 5-stack customs in 15 mins — hop into the Late Night Gaming lounge!",
      reactions: [{ emoji: "🎮", count: 9 }],
    },
  ],
  marketplace: [
    {
      id: "mk1",
      senderName: "Sam Brooks",
      senderRole: "Junior",
      initials: "SB",
      timestamp: "5:20 PM",
      text: "Selling an unused TI-84 Plus CE + mechanical keyboard keycap set, pickup at North Quad.",
      reactions: [{ emoji: "👀", count: 4 }],
    },
  ],
};

const ACTIVE_MEMBERS = [
  { name: "Maya Lin", role: "Host", status: "online" },
  { name: "Priya Nair", role: "CS Soph", status: "online" },
  { name: "Leo Vance", role: "Music Lead", status: "online" },
  { name: "Kai Patel", role: "Mod", status: "online" },
  { name: "Elena Cruz", role: "Open Mic", status: "idle" },
] as const;

const PINNED_RESOURCES = [
  {
    title: "Midterm Study Room Map",
    meta: "Updated 2h ago • West Hall",
  },
  {
    title: "Campus Safety & Quiet Hours",
    meta: "Community Guidelines",
  },
] as const;

const QUICK_EMOJIS = ["🔥", "😂", "☕", "🎉", "💻", "🎸"] as const;

export function ChatLayout({
  profile,
  friendships,
  onlineCount,
  initialGroupId = null,
  initialInviteCode = null,
}: ChatLayoutProps) {
  const supabase = useMemo(() => createClient(), []);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [activeTarget, setActiveTarget] = useState<
    | { kind: "channel"; id: string }
    | { kind: "group"; id: string }
  >(
    initialGroupId
      ? { kind: "group", id: initialGroupId }
      : { kind: "channel", id: "general-lounge" }
  );

  // Public demo channel messages
  const [messagesByChannel, setMessagesByChannel] =
    useState<Record<string, ChannelMessage[]>>(INITIAL_MESSAGES);

  // Real Supabase Friend Group Chats state
  const [groupChats, setGroupChats] = useState<GroupChatSummary[]>([]);
  const [groupMessages, setGroupMessages] = useState<GroupChatMessageRecord[]>(
    []
  );
  const [isLoadingGroupMessages, setIsLoadingGroupMessages] = useState(false);
  const [isSendingGroupMessage, setIsSendingGroupMessage] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [copiedInviteCode, setCopiedInviteCode] = useState(false);

  // Modals
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [isJoinGroupOpen, setIsJoinGroupOpen] = useState(
    Boolean(initialInviteCode)
  );

  const [draft, setDraft] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [attachedNote, setAttachedNote] = useState<string | null>(null);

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

  // Load user's group chats on mount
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
    setGroupError(null);
    try {
      const res = await fetch(`/api/group-chats/${groupId}/messages`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        messages?: GroupChatMessageRecord[];
        error?: string;
      };
      if (!res.ok) {
        setGroupError(data.error || "Unable to load group chat messages.");
        return;
      }
      if (Array.isArray(data.messages)) {
        setGroupMessages(data.messages);
      }
    } catch {
      setGroupError("Could not reach server for group messages.");
    }
  }, []);

  // Load messages + subscribe to Supabase Realtime (+ gentle 8s fallback poll) when viewing a Group Chat
  useEffect(() => {
    if (activeTarget.kind !== "group") return;
    const groupId = activeTarget.id;

    let mounted = true;
    setIsLoadingGroupMessages(true);
    void fetchGroupMessages(groupId).finally(() => {
      if (mounted) setIsLoadingGroupMessages(false);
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
  }, [activeTarget, fetchGroupMessages, supabase]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [groupMessages.length, activeTarget]);

  const activeChannel =
    CHANNELS.find(
      (c) =>
        activeTarget.kind === "channel" && c.id === activeTarget.id
    ) ?? CHANNELS[0];

  const activeGroup =
    activeTarget.kind === "group"
      ? groupChats.find((g) => g.id === activeTarget.id) ?? null
      : null;

  const channelMessages = useMemo(() => {
    if (activeTarget.kind !== "channel") return [];
    const list = messagesByChannel[activeTarget.id] ?? [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q)
    );
  }, [messagesByChannel, activeTarget, searchTerm]);

  const filteredGroupMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return groupMessages;
    return groupMessages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        (m.sender?.full_name ?? "").toLowerCase().includes(q)
    );
  }, [groupMessages, searchTerm]);

  const handleSendMessage = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed && !attachedNote) return;

    if (activeTarget.kind === "group") {
      if (!trimmed) return;
      setIsSendingGroupMessage(true);
      setGroupError(null);
      try {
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
          setGroupError(data.error || "Failed to send message.");
          return;
        }
        setGroupMessages((prev) => {
          if (prev.some((m) => m.id === data.message!.id)) return prev;
          return [...prev, data.message!];
        });
        setDraft("");
        setShowEmojiPicker(false);
      } finally {
        setIsSendingGroupMessage(false);
      }
      return;
    }

    const newMessage: ChannelMessage = {
      id: `msg-${Date.now()}`,
      senderName: profile.full_name,
      senderRole: profile.major_or_stream || "Open Lounge",
      initials: profile.full_name.slice(0, 2).toUpperCase(),
      timestamp: new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      }),
      text: trimmed || "Shared a campus note",
      attachment: attachedNote
        ? {
            title: attachedNote,
            subtitle: "Shared attachment",
          }
        : undefined,
      reactions: [],
    };

    setMessagesByChannel((prev) => ({
      ...prev,
      [activeTarget.id]: [...(prev[activeTarget.id] ?? []), newMessage],
    }));
    setDraft("");
    setAttachedNote(null);
    setShowEmojiPicker(false);
  };

  const toggleReaction = (messageId: string, emoji: string) => {
    if (activeTarget.kind !== "channel") return;
    const channelId = activeTarget.id;
    setMessagesByChannel((prev) => ({
      ...prev,
      [channelId]: (prev[channelId] ?? []).map((msg) => {
        if (msg.id !== messageId) return msg;
        const existing = msg.reactions.find((r) => r.emoji === emoji);
        if (!existing) {
          return {
            ...msg,
            reactions: [...msg.reactions, { emoji, count: 1, reacted: true }],
          };
        }
        return {
          ...msg,
          reactions: msg.reactions.map((r) =>
            r.emoji === emoji
              ? {
                  ...r,
                  count: r.reacted ? Math.max(0, r.count - 1) : r.count + 1,
                  reacted: !r.reacted,
                }
              : r
          ),
        };
      }),
    }));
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

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col">
      <DormRoomHeader profile={profile} onlineCount={onlineCount} />

      <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-4 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Left Sidebar: Group Chats, Channels & Direct Messages */}
        <aside className="glass-panel flex flex-col justify-between rounded-3xl border border-white/[0.07] p-4 lg:col-span-3">
          <div className="space-y-5">
            {/* Joined Friend Group Chats */}
            <div>
              <div className="mb-2 flex items-center justify-between px-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Group Chats
                </p>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsJoinGroupOpen(true)}
                    title="Join with invite code"
                    className="rounded-lg border border-white/10 bg-white/[0.04] p-1 text-slate-300 hover:border-violet-400/40 hover:text-white"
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
                <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-3 text-[11px] text-slate-400">
                  No group chats yet. Create one or join via invite code.
                </div>
              ) : (
                <div className="space-y-1">
                  {groupChats.map((group) => {
                    const active =
                      activeTarget.kind === "group" &&
                      activeTarget.id === group.id;
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() =>
                          setActiveTarget({ kind: "group", id: group.id })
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

            {/* Public Channels */}
            <div>
              <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Text Channels
              </p>
              <div className="space-y-1">
                {CHANNELS.map((ch) => {
                  const active =
                    activeTarget.kind === "channel" &&
                    activeTarget.id === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() =>
                        setActiveTarget({ kind: "channel", id: ch.id })
                      }
                      className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition ${
                        active
                          ? "border border-violet-400/35 bg-violet-500/20 text-white"
                          : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                      }`}
                    >
                      <Hash
                        className={`h-3.5 w-3.5 ${
                          active ? "text-violet-300" : "text-slate-500"
                        }`}
                      />
                      <span>{ch.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Direct Messages */}
            <div>
              <div className="mb-2 flex items-center justify-between px-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Direct Messages
                </p>
                <Link
                  href="/lobby"
                  className="text-[10px] font-semibold text-violet-300 hover:text-white"
                >
                  Vaults
                </Link>
              </div>

              {acceptedFriends.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-3 text-[11px] text-slate-400">
                  Accepted friends from matches appear here for private Friend
                  Vault DMs.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {acceptedFriends.map((friend) => (
                    <Link
                      key={friend.id}
                      href="/lobby"
                      className="flex items-center justify-between rounded-xl px-2.5 py-2 text-xs text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            friend.peer.is_online
                              ? "bg-emerald-400"
                              : "bg-slate-600"
                          }`}
                        />
                        <span className="truncate">{friend.peer.full_name}</span>
                      </span>
                      <MessageSquareLock className="h-3 w-3 shrink-0 text-indigo-300" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Center: Group Chat OR Channel Message Feed + Frosted Input Bar */}
        <main className="glass-panel-strong flex min-h-[560px] flex-col overflow-hidden rounded-3xl border border-white/[0.07] lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
            {activeTarget.kind === "group" && activeGroup ? (
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-violet-300" />
                  <h1 className="truncate text-sm font-bold text-white">
                    {activeGroup.name}
                  </h1>
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {activeGroup.member_count} members
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                  <span>
                    Invite code:{" "}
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
                    {copiedInviteCode ? "Copied link" : "Copy Invite"}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2">
                  <Hash className="h-4 w-4 text-violet-300" />
                  <h1 className="text-sm font-bold text-white">
                    {activeChannel.name}
                  </h1>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {activeChannel.topic}
                </p>
              </div>
            )}

            <div className="relative w-full sm:w-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter chat..."
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>

          {groupError && activeTarget.kind === "group" && (
            <div className="mx-5 mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {groupError}
            </div>
          )}

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {activeTarget.kind === "group" ? (
              isLoadingGroupMessages ? (
                <div className="flex h-48 items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-violet-400" />
                </div>
              ) : filteredGroupMessages.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center text-center">
                  <Users className="mb-2 h-7 w-7 text-violet-400/70" />
                  <p className="text-xs font-semibold text-white">
                    Welcome to {activeGroup?.name ?? "Group Chat"}
                  </p>
                  <p className="mt-1 max-w-xs text-[11px] text-slate-400">
                    Share the invite code above or send the first message below.
                  </p>
                </div>
              ) : (
                filteredGroupMessages.map((msg) => {
                  const senderName = msg.sender?.full_name || "DormRoom Member";
                  const badge =
                    msg.sender?.is_verified &&
                    msg.sender?.account_type !== "OPEN_GUEST" &&
                    msg.sender?.university_name
                      ? msg.sender.university_name
                      : "Open Lounge";
                  return (
                    <div
                      key={msg.id}
                      className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3.5"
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
                            {new Date(msg.created_at).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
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
            ) : (
              channelMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3.5"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500/70 to-violet-500/70 text-xs font-bold text-white">
                    {msg.initials}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white">
                        {msg.senderName}
                      </span>
                      <span className="rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                        {msg.senderRole}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {msg.timestamp}
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-200">
                      {msg.text}
                    </p>

                    {msg.attachment && (
                      <div className="inline-flex items-center gap-2.5 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3 py-2 text-xs">
                        <FileText className="h-4 w-4 text-violet-300" />
                        <div>
                          <p className="font-semibold text-white">
                            {msg.attachment.title}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {msg.attachment.subtitle}
                          </p>
                        </div>
                      </div>
                    )}

                    {msg.reactions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.reactions.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => toggleReaction(msg.id, r.emoji)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition ${
                              r.reacted
                                ? "border-violet-400/50 bg-violet-500/25 text-white"
                                : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25"
                            }`}
                          >
                            <span>{r.emoji}</span>
                            <span>{r.count}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Frosted Chat Input Bar */}
          <div className="relative border-t border-white/[0.08] bg-black/30 p-3.5">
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

            {attachedNote && activeTarget.kind === "channel" && (
              <div className="mb-2 inline-flex items-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/15 px-3 py-1 text-xs text-violet-200">
                <FileText className="h-3.5 w-3.5" />
                <span>{attachedNote}</span>
                <button
                  type="button"
                  onClick={() => setAttachedNote(null)}
                  className="text-slate-300 hover:text-white"
                >
                  &times;
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => void handleSendMessage(e)}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => setShowEmojiPicker((prev) => !prev)}
                className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-slate-300 hover:border-violet-400/40 hover:text-white"
                title="Insert emoji"
              >
                <Smile className="h-4 w-4" />
              </button>

              {activeTarget.kind === "channel" && (
                <button
                  type="button"
                  onClick={() => setAttachedNote("Lecture_Notes_Snippet.pdf")}
                  className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-slate-300 hover:border-violet-400/40 hover:text-white"
                  title="Attach study note"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
              )}

              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  activeTarget.kind === "group" && activeGroup
                    ? `Message ${activeGroup.name}...`
                    : `Message #${activeChannel.name}...`
                }
                maxLength={1000}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />

              <button
                type="submit"
                disabled={
                  isSendingGroupMessage || (!draft.trim() && !attachedNote)
                }
                className="uiverse-glow-btn inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {isSendingGroupMessage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </main>

        {/* Right Sidebar: Online Members & Pinned Resources */}
        <aside className="glass-panel flex flex-col gap-5 rounded-3xl border border-white/[0.07] p-4 lg:col-span-3">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Users className="h-3.5 w-3.5 text-emerald-400" />
                Online &mdash; {Math.max(142, onlineCount)}
              </h2>
            </div>

            <div className="space-y-2">
              {ACTIVE_MEMBERS.map((member) => (
                <div
                  key={member.name}
                  className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        member.status === "online"
                          ? "bg-emerald-400"
                          : "bg-amber-400"
                      }`}
                    />
                    <span className="text-xs font-medium text-white">
                      {member.name}
                    </span>
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] text-slate-300">
                    {member.role}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Pin className="h-3.5 w-3.5 text-violet-300" />
              Pinned Resources
            </h2>
            <div className="space-y-2">
              {PINNED_RESOURCES.map((res) => (
                <div
                  key={res.title}
                  className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3"
                >
                  <p className="text-xs font-semibold text-white">
                    {res.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {res.meta}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      <CreateGroupChatModal
        isOpen={isCreateGroupOpen}
        acceptedFriends={acceptedFriends}
        onClose={() => setIsCreateGroupOpen(false)}
        onCreated={(group) => {
          upsertGroupChat(group);
          setActiveTarget({ kind: "group", id: group.id });
        }}
      />

      <JoinGroupChatModal
        isOpen={isJoinGroupOpen}
        initialInviteCode={initialInviteCode ?? ""}
        onClose={() => setIsJoinGroupOpen(false)}
        onJoined={(group) => {
          upsertGroupChat(group);
          setActiveTarget({ kind: "group", id: group.id });
        }}
      />
    </div>
  );
}
