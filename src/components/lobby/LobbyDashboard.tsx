"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Camera,
  CameraOff,
  Flame,
  Globe2,
  Headphones,
  MessageSquareText,
  Mic,
  MicOff,
  PhoneIncoming,
  PhoneOff,
  Radio,
  RefreshCw,
  Sparkles,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  useMatchmakingSocket,
  type FriendAcceptedEventPayload,
} from "@/hooks/useMatchmakingSocket";
import { createClient } from "@/lib/supabase/client";
import type {
  AppRuntimeSettings,
  CrossCollegeRegion,
  FriendshipRecord,
  GroupChatSummary,
  MatchModality,
  MatchScope,
  Profile,
} from "@/types/database";
import { DormRoomHeader } from "@/components/layout/DormRoomHeader";
import {
  CreateGroupChatModal,
  JoinGroupChatModal,
} from "@/components/group-chats/GroupChatModals";
import { FriendsDrawer } from "@/components/lobby/FriendsDrawer";
import { FriendVaultModal } from "@/components/lobby/FriendVaultModal";
import { LiveHangoutRoom } from "@/components/lobby/LiveHangoutRoom";

interface LobbyDashboardProps {
  profile: Profile;
  initialFriendships: FriendshipRecord[];
  campusOnlineCount: number;
  globalOnlineCount: number;
  initialRuntimeSettings: AppRuntimeSettings;
}

const LOBBY_ICEBREAKERS = [
  "If you could only eat at one campus spot for a year, which one?",
  "What is the best late-night study snack in your dorm?",
  "Which class surprised you the most this semester?",
  "Drop your current go-to coding or study playlist track.",
  "If your dorm hall had a theme song, what would it be?",
] as const;

function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function LobbyDashboard({
  profile,
  initialFriendships,
  globalOnlineCount,
  initialRuntimeSettings,
}: LobbyDashboardProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);

  const isOpenGuest = profile.account_type === "OPEN_GUEST";
  const isVerifiedStudent = profile.is_verified && !isOpenGuest;

  const [scope, setScope] = useState<MatchScope>(
    isOpenGuest ? "OPEN_LOUNGE" : "MY_CAMPUS"
  );
  const [crossCollegeRegion, setCrossCollegeRegion] =
    useState<CrossCollegeRegion>("GLOBAL");
  const [modality, setModality] = useState<MatchModality>("audio");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeVaultFriendshipId, setActiveVaultFriendshipId] = useState<
    string | null
  >(null);
  const [friendships, setFriendships] =
    useState<FriendshipRecord[]>(initialFriendships);

  // Group Chats state + modals
  const [groupChats, setGroupChats] = useState<GroupChatSummary[]>([]);
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [isJoinGroupOpen, setIsJoinGroupOpen] = useState(false);

  // Preview & dock state
  const [isPreviewCamOn, setIsPreviewCamOn] = useState(false);
  const [isPreviewMicMuted, setIsPreviewMicMuted] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showIcebreaker, setShowIcebreaker] = useState(true);
  const [icebreakerIdx, setIcebreakerIdx] = useState(0);
  const [lobbySeconds, setLobbySeconds] = useState(0);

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
        // Ignore silent fetch errors if migration is pending
      }
    }
    void loadGroups();
    return () => {
      active = false;
    };
  }, []);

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
    messages,
    partnerLeftReason,
    roomFriendState,
    incomingRoomFriendshipId,
    directCall,
    joinQueue,
    cancelQueue,
    sendMessage,
    sendFriendRequest,
    acceptFriendRequest,
    skipMatch,
    leaveRoom,
    startDirectCall,
    acceptDirectCall,
    rejectDirectCall,
    endDirectCall,
    clearDirectCallNotice,
  } = useMatchmakingSocket({
    initialOnlineCount: globalOnlineCount,
    initialRuntimeSettings,
    existingFriendships: friendships,
    onFriendRequestSent: upsertFriendship,
    onFriendRequestReceived: upsertFriendship,
    onFriendRequestAccepted: handleFriendAcceptedEvent,
    onForceDisconnect: handleForceDisconnect,
  });

  // Stop local preview camera as soon as a live match starts or Text-Only mode is chosen
  const stopPreviewStream = useCallback(() => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((track) => track.stop());
      previewStreamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (modality === "text") {
      setIsPreviewCamOn(false);
    }
  }, [modality]);

  useEffect(() => {
    if (queueState === "matched" || !isPreviewCamOn || modality === "text") {
      stopPreviewStream();
      return;
    }

    let cancelled = false;
    setPreviewError(null);

    async function startPreview() {
      if (typeof navigator === "undefined" || !navigator.mediaDevices) {
        setPreviewError("Camera preview unavailable in this browser.");
        setIsPreviewCamOn(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        previewStreamRef.current = stream;
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
          void previewVideoRef.current.play().catch(() => undefined);
        }
      } catch {
        if (!cancelled) {
          setPreviewError("Camera permission denied or unavailable.");
          setIsPreviewCamOn(false);
        }
      }
    }

    void startPreview();

    return () => {
      cancelled = true;
      stopPreviewStream();
    };
  }, [isPreviewCamOn, modality, queueState, stopPreviewStream]);

  // Lobby search timer
  useEffect(() => {
    if (queueState !== "searching") {
      setLobbySeconds(0);
      return;
    }
    setLobbySeconds(0);
    const interval = setInterval(() => {
      setLobbySeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [queueState]);

  const isSelectedScopeDisabled =
    (scope === "OPEN_LOUNGE" && !runtimeSettings.open_lounge_enabled) ||
    (scope !== "OPEN_LOUNGE" && !runtimeSettings.student_lounge_enabled);

  const pendingIncomingCount = friendships.filter(
    (item) => item.status === "PENDING" && item.addressee_id === profile.id
  ).length;

  const acceptedFriends = useMemo(
    () => friendships.filter((item) => item.status === "ACCEPTED"),
    [friendships]
  );

  const activeVaultFriendship = useMemo(
    () =>
      friendships.find(
        (item) =>
          item.id === activeVaultFriendshipId && item.status === "ACCEPTED"
      ) ?? null,
    [friendships, activeVaultFriendshipId]
  );

  const onlineUserSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  const handleRespondToRequest = async (
    friendshipId: string,
    decision: "ACCEPTED" | "DECLINED"
  ) => {
    if (decision === "ACCEPTED") {
      const sentViaSocket = acceptFriendRequest({ friendshipId });
      if (sentViaSocket) {
        setFriendships((prev) =>
          prev.map((item) =>
            item.id === friendshipId ? { ...item, status: "ACCEPTED" } : item
          )
        );
        return;
      }
    }

    const { error } = await supabase
      .from("friendships")
      .update({ status: decision })
      .eq("id", friendshipId);

    if (!error) {
      setFriendships((prev) =>
        decision === "DECLINED"
          ? prev.filter((item) => item.id !== friendshipId)
          : prev.map((item) =>
              item.id === friendshipId ? { ...item, status: "ACCEPTED" } : item
            )
      );
    }
  };

  const scopeModeLabel =
    scope === "MY_CAMPUS"
      ? profile.university_name || "My Campus"
      : scope === "CROSS_COLLEGE"
      ? crossCollegeRegion === "CITY"
        ? `Cross-College (${profile.city})`
        : "Cross-College"
      : "Open Lounge";

  const scopeSubtitleTarget =
    scope === "MY_CAMPUS"
      ? profile.university_name || "your campus"
      : scope === "CROSS_COLLEGE"
      ? `colleges (${
          crossCollegeRegion === "CITY" ? profile.city : "Global"
        })`
      : "Open Lounge worldwide";

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col">
      <DormRoomHeader
        profile={profile}
        onlineCount={onlineCount}
        isSocketConnected={isConnected}
        modeLabel={scopeModeLabel}
        pendingFriendCount={pendingIncomingCount}
        onOpenFriendsDrawer={() => setIsDrawerOpen(true)}
        onBeforeSignOut={() => {
          stopPreviewStream();
          leaveRoom();
        }}
      />

      <div className="mx-auto flex w-full max-w-[1440px] flex-1">
        <main className="flex flex-1 flex-col px-4 py-6 sm:px-7">
          {connectionError && (
            <div className="mb-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              {connectionError}
            </div>
          )}

          {queueState === "matched" && activeRoom ? (
            <LiveHangoutRoom
              socket={socket}
              currentUserId={profile.id}
              room={activeRoom}
              messages={messages}
              partnerLeftReason={partnerLeftReason}
              roomFriendState={roomFriendState}
              incomingFriendshipId={incomingRoomFriendshipId}
              videoUnlockEnabled={runtimeSettings.video_unlock_enabled}
              groupChats={groupChats}
              onGroupChatJoined={upsertGroupChat}
              onGroupChatCreated={upsertGroupChat}
              onSendMessage={sendMessage}
              onSendFriendRequest={sendFriendRequest}
              onAcceptFriendRequest={acceptFriendRequest}
              onSkipMatch={() =>
                skipMatch(
                  scope,
                  crossCollegeRegion,
                  activeRoom.modality ?? modality
                )
              }
              onEndSession={leaveRoom}
            />
          ) : (
            <div className="flex flex-1 flex-col justify-between gap-6">
              <div className="space-y-5">
                {/* Single Segmented Scope Bar */}
                <section className="rounded-2xl border border-white/[0.07] bg-[#131126]/80 p-1.5 backdrop-blur-xl">
                  <div
                    className="grid grid-cols-1 gap-1.5 sm:grid-cols-3"
                    role="tablist"
                    aria-label="Matching scope"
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
                      className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
                        scope === "MY_CAMPUS"
                          ? "border border-indigo-400/35 bg-[#1D1B38] text-white shadow-glow"
                          : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                      }`}
                    >
                      <Building2 className="h-4 w-4 shrink-0" />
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
                      className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
                        scope === "CROSS_COLLEGE"
                          ? "border border-emerald-400/35 bg-[#16292B] text-emerald-200 shadow-glow-emerald"
                          : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                      }`}
                    >
                      <Globe2 className="h-4 w-4 shrink-0" />
                      <span>Cross-College</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={scope === "OPEN_LOUNGE"}
                      disabled={queueState === "searching"}
                      onClick={() => setScope("OPEN_LOUNGE")}
                      className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition disabled:opacity-60 sm:text-sm ${
                        scope === "OPEN_LOUNGE"
                          ? "border border-violet-400/35 bg-[#201B3B] text-white shadow-glow-violet"
                          : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                      }`}
                    >
                      <Users className="h-4 w-4 shrink-0" />
                      <span>Open Lounge (Everyone)</span>
                    </button>
                  </div>

                  {scope === "CROSS_COLLEGE" && (
                    <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/25 px-3.5 py-2">
                      <span className="text-xs font-medium text-slate-400">
                        Region Filter
                      </span>
                      <div className="inline-flex rounded-lg border border-white/[0.07] bg-[#0B0A16] p-0.5">
                        <button
                          type="button"
                          disabled={queueState === "searching"}
                          onClick={() => setCrossCollegeRegion("CITY")}
                          className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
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
                          className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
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
                </section>

                {/* Calm 2-Column Main Stage */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  {/* Left: Your Preview Card */}
                  <section className="flex flex-col justify-between rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-5 backdrop-blur-xl lg:col-span-4">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          modality === "text"
                            ? "bg-indigo-400 shadow-[0_0_8px_rgba(99,102,241,0.85)]"
                            : "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.85)]"
                        }`}
                      />
                      <span className="text-xs font-semibold text-slate-200">
                        Your Preview
                      </span>
                    </div>

                    <div className="my-6 flex flex-1 flex-col items-center justify-center text-center">
                      {isPreviewCamOn && modality === "audio" ? (
                        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0A16]">
                          <video
                            ref={previewVideoRef}
                            autoPlay
                            playsInline
                            muted
                            className="h-full w-full scale-x-[-1] object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex h-24 w-24 items-center justify-center rounded-full border border-indigo-400/35 bg-gradient-to-br from-indigo-500/25 via-violet-500/20 to-[#181533] text-2xl font-bold text-white shadow-[0_0_32px_-4px_rgba(99,102,241,0.55)]">
                          {profile.full_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <p className="mt-4 text-sm font-semibold text-white">
                        {profile.full_name}
                      </p>
                      <p
                        className={`mt-1 text-xs font-medium ${
                          modality === "text"
                            ? "text-indigo-300"
                            : "text-emerald-400"
                        }`}
                      >
                        {modality === "text" ? "Text-Only Ready" : "Audio Ready"}
                      </p>

                      {previewError && (
                        <p className="mt-2 text-[11px] text-amber-300">
                          {previewError}
                        </p>
                      )}

                      {/* Mic & Camera Toggles */}
                      <div className="mt-5 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={modality === "text"}
                          onClick={() => setIsPreviewMicMuted((prev) => !prev)}
                          title={
                            modality === "text"
                              ? "Not needed in Chat Only mode"
                              : isPreviewMicMuted
                              ? "Unmute mic"
                              : "Mute mic"
                          }
                          className={`rounded-xl border p-2.5 transition disabled:cursor-not-allowed disabled:opacity-40 ${
                            isPreviewMicMuted && modality === "audio"
                              ? "border-amber-400/40 bg-amber-500/20 text-amber-200"
                              : "border-white/[0.08] bg-white/[0.04] text-slate-300 hover:border-white/20 hover:text-white"
                          }`}
                        >
                          {isPreviewMicMuted || modality === "text" ? (
                            <MicOff className="h-4 w-4" />
                          ) : (
                            <Mic className="h-4 w-4 text-emerald-400" />
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={modality === "text"}
                          onClick={() => setIsPreviewCamOn((prev) => !prev)}
                          title={
                            modality === "text"
                              ? "Not needed in Chat Only mode"
                              : isPreviewCamOn
                              ? "Turn off camera preview"
                              : "Test camera preview"
                          }
                          className={`rounded-xl border p-2.5 transition disabled:cursor-not-allowed disabled:opacity-40 ${
                            isPreviewCamOn && modality === "audio"
                              ? "border-violet-400/45 bg-violet-500/25 text-white"
                              : "border-white/[0.08] bg-white/[0.04] text-slate-300 hover:border-white/20 hover:text-white"
                          }`}
                        >
                          {isPreviewCamOn && modality === "audio" ? (
                            <Video className="h-4 w-4 text-emerald-300" />
                          ) : (
                            <Camera className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="text-center text-[11px] text-slate-500">
                      {isVerifiedStudent && profile.university_name
                        ? profile.university_name
                        : "Open Lounge Profile"}
                    </div>
                  </section>

                  {/* Center: Matchmaking Radar Card */}
                  <section className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.07] bg-[#131126]/80 p-6 backdrop-blur-xl lg:col-span-8">
                    <div className="pointer-events-none absolute left-1/2 top-1/3 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-600/15 blur-3xl" />

                    {/* Card Top Row: Vibe Tag + Mode Toggle + Live Count */}
                    <div className="relative flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/10 px-3 py-1 text-[11px] font-medium text-violet-200">
                        <Sparkles className="h-3 w-3" />
                        {profile.vibe_intent}
                      </span>

                      <div className="inline-flex rounded-full border border-white/[0.08] bg-[#0B0A16]/85 p-0.5">
                        <button
                          type="button"
                          disabled={queueState === "searching"}
                          onClick={() => setModality("audio")}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition disabled:opacity-60 ${
                            modality === "audio"
                              ? "bg-indigo-500/25 text-white shadow-sm"
                              : "text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          <Headphones className="h-3 w-3" />
                          Blind-Vibe Audio
                        </button>
                        <button
                          type="button"
                          disabled={queueState === "searching"}
                          onClick={() => setModality("text")}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition disabled:opacity-60 ${
                            modality === "text"
                              ? "bg-violet-500/25 text-white shadow-sm"
                              : "text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          <MessageSquareText className="h-3 w-3" />
                          Chat Only (No Mic/Cam)
                        </button>
                      </div>

                      <span className="text-xs font-medium text-emerald-400">
                        {onlineCount.toLocaleString()} Online
                      </span>
                    </div>

                    {/* Orbiting Radar + CTA */}
                    <div className="relative my-6 flex flex-col items-center text-center">
                      <div className="relative mb-6 flex h-44 w-44 items-center justify-center sm:h-48 sm:w-48">
                        <div className="absolute inset-0 rounded-full border border-white/[0.06]" />
                        <div
                          className={`absolute inset-4 rounded-full border border-indigo-400/25 ${
                            queueState === "searching" ? "animate-orbit" : ""
                          }`}
                        >
                          <span className="absolute -top-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-violet-400 shadow-[0_0_12px_rgba(168,85,247,0.9)]" />
                          <span className="absolute -bottom-1.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-indigo-400 shadow-[0_0_10px_rgba(99,102,241,0.9)]" />
                        </div>
                        <div
                          className={`absolute inset-10 rounded-full border border-violet-400/25 ${
                            queueState === "searching"
                              ? "animate-orbit-reverse"
                              : ""
                          }`}
                        >
                          <span className="absolute -right-1 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.9)]" />
                        </div>

                        {queueState === "searching" && (
                          <span className="absolute h-24 w-24 animate-ping rounded-full bg-violet-500/20" />
                        )}

                        <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-violet-400/45 bg-gradient-to-br from-indigo-500/30 via-violet-600/30 to-[#181533] text-white shadow-glow-violet">
                          {queueState === "searching" ? (
                            <Radio className="h-7 w-7 animate-pulse text-violet-200" />
                          ) : modality === "text" ? (
                            <MessageSquareText className="h-7 w-7 text-indigo-200" />
                          ) : (
                            <Headphones className="h-7 w-7 text-violet-200" />
                          )}
                        </div>
                      </div>

                      <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                        {queueState === "searching"
                          ? "Waiting in the Lobby"
                          : modality === "text"
                          ? "Ready for a Text-Only Match"
                          : "Ready for a Blind-Vibe Match"}
                      </h1>
                      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                        {queueState === "searching"
                          ? `Searching ${scopeSubtitleTarget} (${
                              modality === "text" ? "Text-Only" : "Audio-First"
                            })...`
                          : modality === "text"
                          ? `Zero camera or mic needed — instant text chat across ${scopeSubtitleTarget}`
                          : `Audio-first matching across ${scopeSubtitleTarget}`}
                      </p>

                      <div className="mt-5 w-full max-w-xs">
                        {isSelectedScopeDisabled ? (
                          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-200">
                            {scope === "OPEN_LOUNGE"
                              ? "Open Lounge matchmaking is temporarily paused by moderation."
                              : "Student Lounge matchmaking is temporarily paused by moderation."}
                          </div>
                        ) : queueState === "idle" ? (
                          <button
                            type="button"
                            onClick={() =>
                              joinQueue(scope, crossCollegeRegion, modality)
                            }
                            className="uiverse-glow-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-6 py-3 text-sm font-bold text-white"
                          >
                            {modality === "text" ? (
                              <MessageSquareText className="h-4 w-4" />
                            ) : (
                              <Headphones className="h-4 w-4" />
                            )}
                            <span>
                              {modality === "text"
                                ? "Start Text-Only Chat"
                                : "Start Blind-Vibe Audio Chat"}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={cancelQueue}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-5 py-3 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                          >
                            <X className="h-4 w-4" />
                            Cancel Search ({formatTimer(lobbySeconds)})
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Single-Line Icebreaker + Shuffle Row */}
                    {showIcebreaker ? (
                      <div className="relative flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3.5 text-xs">
                        <p className="min-w-0 truncate text-slate-300">
                          <span className="mr-1.5 inline-flex items-center gap-1 font-semibold text-amber-300">
                            <Flame className="h-3.5 w-3.5" />
                            Icebreaker:
                          </span>
                          <span className="text-slate-300">
                            &ldquo;{LOBBY_ICEBREAKERS[icebreakerIdx]}&rdquo;
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setIcebreakerIdx(
                              (prev) => (prev + 1) % LOBBY_ICEBREAKERS.length
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-slate-400 transition hover:text-white"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Shuffle
                        </button>
                      </div>
                    ) : (
                      <div className="border-t border-white/[0.05] pt-3 text-center text-[11px] text-slate-500">
                        Icebreakers hidden — click Icebreakers below to show
                      </div>
                    )}
                  </section>
                </div>
              </div>

              {/* Bottom Control Bar placed cleanly in flow with generous vertical spacing */}
              <div className="mt-2 flex justify-center pb-2">
                <div className="glass-dock flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/[0.08] px-3.5 py-2 sm:gap-3">
                  <button
                    type="button"
                    disabled={modality === "text"}
                    onClick={() => setIsPreviewMicMuted((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      isPreviewMicMuted && modality === "audio"
                        ? "bg-amber-500/20 text-amber-200"
                        : "bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]"
                    }`}
                  >
                    {isPreviewMicMuted || modality === "text" ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4 text-emerald-400" />
                    )}
                    <span>
                      {isPreviewMicMuted && modality === "audio"
                        ? "Muted"
                        : "Mute"}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={modality === "text"}
                    onClick={() => setIsPreviewCamOn((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      isPreviewCamOn && modality === "audio"
                        ? "bg-violet-500/25 text-white"
                        : "bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]"
                    }`}
                  >
                    {isPreviewCamOn && modality === "audio" ? (
                      <Camera className="h-4 w-4 text-emerald-300" />
                    ) : (
                      <CameraOff className="h-4 w-4" />
                    )}
                    <span>Camera</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowIcebreaker((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      showIcebreaker
                        ? "bg-indigo-500/20 text-indigo-200"
                        : "bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]"
                    }`}
                  >
                    <Flame className="h-4 w-4 text-amber-400" />
                    <span>Icebreakers</span>
                  </button>

                  <span className="rounded-xl border border-white/[0.08] bg-black/35 px-3 py-2 font-mono text-xs font-semibold text-slate-200">
                    {formatTimer(lobbySeconds)}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      if (queueState === "searching") {
                        cancelQueue();
                      } else {
                        router.push("/lounges");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white shadow-glow-rose transition hover:bg-rose-400"
                  >
                    <PhoneOff className="h-3.5 w-3.5" />
                    <span>Leave Lobby</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>

        <FriendsDrawer
          currentUserId={profile.id}
          friendships={friendships}
          groupChats={groupChats}
          onlineUserIds={onlineUserIds}
          isOpenMobile={isDrawerOpen}
          onCloseMobile={() => setIsDrawerOpen(false)}
          onRespondToRequest={handleRespondToRequest}
          onOpenFriendVault={(friend) => setActiveVaultFriendshipId(friend.id)}
          onOpenCreateGroupChat={() => setIsCreateGroupOpen(true)}
          onOpenJoinGroupChat={() => setIsJoinGroupOpen(true)}
        />
      </div>

      {/* Global Incoming Direct Call Banner when Friend Vault modal is closed */}
      {directCall.status === "incoming_ringing" &&
        directCall.friendshipId &&
        directCall.peer &&
        activeVaultFriendshipId !== directCall.friendshipId && (
          <div className="glass-panel-strong fixed bottom-6 right-4 z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-emerald-500/40 p-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <PhoneIncoming className="h-5 w-5 animate-bounce" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">
                  {directCall.peer.full_name}
                </p>
                <p className="text-xs text-slate-400">
                  Incoming {directCall.callType.toLowerCase()} call &bull;{" "}
                  {directCall.peer.is_verified &&
                  directCall.peer.account_type !== "OPEN_GUEST" &&
                  directCall.peer.university_name
                    ? directCall.peer.university_name
                    : "Open Lounge"}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = directCall.friendshipId;
                      if (!targetId) return;
                      setActiveVaultFriendshipId(targetId);
                      acceptDirectCall(targetId);
                    }}
                    className="flex-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (directCall.friendshipId) {
                        rejectDirectCall(directCall.friendshipId);
                      }
                    }}
                    className="flex-1 rounded-xl border border-white/10 bg-canvas px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      <FriendVaultModal
        friendship={activeVaultFriendship}
        currentUserId={profile.id}
        isPeerOnline={
          activeVaultFriendship
            ? onlineUserSet.has(activeVaultFriendship.peer.id) ||
              activeVaultFriendship.peer.is_online
            : false
        }
        socket={socket}
        directCall={directCall}
        onClose={() => setActiveVaultFriendshipId(null)}
        onStartDirectCall={startDirectCall}
        onAcceptDirectCall={acceptDirectCall}
        onRejectDirectCall={rejectDirectCall}
        onEndDirectCall={endDirectCall}
        onClearNotice={clearDirectCallNotice}
      />

      <CreateGroupChatModal
        isOpen={isCreateGroupOpen}
        acceptedFriends={acceptedFriends}
        onClose={() => setIsCreateGroupOpen(false)}
        onCreated={upsertGroupChat}
      />

      <JoinGroupChatModal
        isOpen={isJoinGroupOpen}
        onClose={() => setIsJoinGroupOpen(false)}
        onJoined={(group) => {
          upsertGroupChat(group);
          router.push(`/chat?group=${group.id}`);
        }}
      />
    </div>
  );
}
