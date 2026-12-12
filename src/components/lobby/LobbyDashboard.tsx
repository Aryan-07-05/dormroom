"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Camera,
  CameraOff,
  Flame,
  Globe2,
  Headphones,
  Mic,
  MicOff,
  PhoneIncoming,
  PhoneOff,
  Radio,
  RefreshCw,
  SlidersHorizontal,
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
  MatchScope,
  Profile,
} from "@/types/database";
import { DormRoomHeader } from "@/components/layout/DormRoomHeader";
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

const PREVIEW_LOUNGES = [
  {
    id: "cs-101",
    title: "CS 101 Survival Huddle",
    active: 24,
    category: "Study",
  },
  {
    id: "dorm-jam",
    title: "Dorm Room Jam Session",
    active: 12,
    category: "Music",
  },
  {
    id: "midnight-coffee",
    title: "Midnight Coffee & Study",
    active: 18,
    category: "Study",
  },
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
  const [isOnline, setIsOnline] = useState<boolean>(profile.is_online ?? true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeVaultFriendshipId, setActiveVaultFriendshipId] = useState<
    string | null
  >(null);
  const [friendships, setFriendships] =
    useState<FriendshipRecord[]>(initialFriendships);

  // Lobby preview & dock controls state
  const [isPreviewCamOn, setIsPreviewCamOn] = useState(false);
  const [isPreviewMicMuted, setIsPreviewMicMuted] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showIcebreaker, setShowIcebreaker] = useState(true);
  const [icebreakerIdx, setIcebreakerIdx] = useState(0);
  const [lobbySeconds, setLobbySeconds] = useState(0);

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

  // Stop local preview camera as soon as a live match starts so WebRTC has exclusive access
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
    if (queueState === "matched" || !isPreviewCamOn) {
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
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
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
  }, [isPreviewCamOn, queueState, stopPreviewStream]);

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

  const activeVaultFriendship = useMemo(
    () =>
      friendships.find(
        (item) =>
          item.id === activeVaultFriendshipId && item.status === "ACCEPTED"
      ) ?? null,
    [friendships, activeVaultFriendshipId]
  );

  const onlineUserSet = useMemo(
    () => new Set(onlineUserIds),
    [onlineUserIds]
  );

  const handleToggleOnline = async () => {
    const nextOnline = !isOnline;
    setIsOnline(nextOnline);
    await supabase
      .from("profiles")
      .update({ is_online: nextOnline })
      .eq("id", profile.id);
  };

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

  const cycleMatchScope = () => {
    if (queueState === "searching" || isOpenGuest) return;
    setScope((prev) =>
      prev === "MY_CAMPUS"
        ? "CROSS_COLLEGE"
        : prev === "CROSS_COLLEGE"
        ? "OPEN_LOUNGE"
        : "MY_CAMPUS"
    );
  };

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col">
      <DormRoomHeader
        profile={profile}
        onlineCount={onlineCount}
        isSocketConnected={isConnected}
        isOnline={isOnline}
        onToggleOnline={handleToggleOnline}
        pendingFriendCount={pendingIncomingCount}
        onOpenFriendsDrawer={() => setIsDrawerOpen(true)}
        onBeforeSignOut={() => {
          stopPreviewStream();
          leaveRoom();
        }}
      />

      <div className="mx-auto flex w-full max-w-[1440px] flex-1">
        <main className="flex-1 px-4 py-5 pb-28 sm:px-6 lg:py-7">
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
              onSendMessage={sendMessage}
              onSendFriendRequest={sendFriendRequest}
              onAcceptFriendRequest={acceptFriendRequest}
              onSkipMatch={() => skipMatch(scope, crossCollegeRegion)}
              onEndSession={leaveRoom}
            />
          ) : (
            <div className="space-y-5">
              {/* Scope Selector Pills */}
              <section className="glass-panel rounded-2xl p-2">
                <div
                  className="grid grid-cols-1 gap-2 sm:grid-cols-3"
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
                        ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-glow"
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
                        ? "bg-emerald-500 text-slate-950 shadow-glow-emerald"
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
                        ? "bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 text-white shadow-glow-violet"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                    }`}
                  >
                    <Users className="h-4 w-4 shrink-0" />
                    <span>Open Lounge (Everyone)</span>
                  </button>
                </div>

                {scope === "CROSS_COLLEGE" && (
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-canvas/60 px-3 py-2">
                    <span className="text-xs font-medium text-slate-400">
                      Region Filter
                    </span>
                    <div className="inline-flex rounded-lg border border-white/[0.08] bg-surface p-0.5">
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

              {/* 3-Column Lobby Workspace matching Page 1 */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left: Local Webcam Preview Card */}
                <section className="glass-panel flex flex-col justify-between overflow-hidden rounded-3xl p-4 lg:col-span-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                      <span className="text-xs font-semibold text-white">
                        Your Preview
                      </span>
                    </div>
                    <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-medium text-slate-300">
                      {isVerifiedStudent
                        ? profile.university_name
                        : "Open Lounge"}
                    </span>
                  </div>

                  <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/[0.08] bg-[#090814]">
                    {isPreviewCamOn ? (
                      <video
                        ref={previewVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full scale-x-[-1] object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-3 p-6 text-center">
                        <div className="flex h-20 w-20 items-center justify-center rounded-full border border-violet-400/40 bg-gradient-to-br from-indigo-500/30 via-violet-500/25 to-emerald-500/20 text-xl font-bold text-white shadow-glow-violet">
                          {profile.full_name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-white">
                            {profile.full_name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {isVerifiedStudent && profile.major_or_stream
                              ? `${profile.major_or_stream}`
                              : "Audio-First Blind Vibe Ready"}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Live indicator + quick overlay controls */}
                    <div className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-slate-200 backdrop-blur-md">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isPreviewCamOn ? "bg-rose-400 animate-pulse" : "bg-emerald-400"
                        }`}
                      />
                      <span>{isPreviewCamOn ? "CAM PREVIEW" : "BLIND-VIBE"}</span>
                    </div>

                    <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsPreviewMicMuted((prev) => !prev)}
                        title={isPreviewMicMuted ? "Unmute mic" : "Mute mic"}
                        className={`rounded-xl border p-2 backdrop-blur-md transition ${
                          isPreviewMicMuted
                            ? "border-amber-400/40 bg-amber-500/20 text-amber-200"
                            : "border-white/15 bg-black/50 text-white hover:bg-white/15"
                        }`}
                      >
                        {isPreviewMicMuted ? (
                          <MicOff className="h-3.5 w-3.5" />
                        ) : (
                          <Mic className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsPreviewCamOn((prev) => !prev)}
                        title={
                          isPreviewCamOn
                            ? "Turn off camera preview"
                            : "Test camera preview"
                        }
                        className={`rounded-xl border p-2 backdrop-blur-md transition ${
                          isPreviewCamOn
                            ? "border-violet-400/45 bg-violet-500/25 text-white"
                            : "border-white/15 bg-black/50 text-slate-200 hover:bg-white/15"
                        }`}
                      >
                        {isPreviewCamOn ? (
                          <Video className="h-3.5 w-3.5 text-emerald-300" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {previewError && (
                    <p className="mt-2 text-[11px] text-amber-300">
                      {previewError}
                    </p>
                  )}

                  {profile.interests.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {profile.interests.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-indigo-400/20 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </section>

                {/* Center: "Waiting in the Lobby" Orbiting Radar Card */}
                <section className="glass-panel-strong relative flex flex-col items-center justify-between overflow-hidden rounded-3xl p-6 text-center lg:col-span-5">
                  <div className="pointer-events-none absolute -top-24 h-56 w-56 rounded-full bg-violet-600/20 blur-3xl" />
                  <div className="pointer-events-none absolute -bottom-24 h-56 w-56 rounded-full bg-indigo-600/20 blur-3xl" />

                  <div className="relative flex w-full items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/10 px-3 py-1 text-[11px] font-medium text-violet-200">
                      <Sparkles className="h-3 w-3" />
                      {profile.vibe_intent}
                    </span>
                    <span className="text-xs font-medium text-emerald-300">
                      {onlineCount.toLocaleString()} Online
                    </span>
                  </div>

                  {/* Concentric Orbiting Particle Radar */}
                  <div className="relative my-6 flex h-52 w-52 items-center justify-center">
                    <div className="absolute inset-0 rounded-full border border-violet-400/15" />
                    <div
                      className={`absolute inset-4 rounded-full border border-indigo-400/25 ${
                        queueState === "searching" ? "animate-orbit" : ""
                      }`}
                    >
                      <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-violet-400 shadow-[0_0_12px_rgba(168,85,247,0.9)]" />
                      <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.9)]" />
                    </div>
                    <div
                      className={`absolute inset-10 rounded-full border border-violet-400/30 ${
                        queueState === "searching" ? "animate-orbit-reverse" : ""
                      }`}
                    >
                      <span className="absolute -right-1 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-indigo-300 shadow-[0_0_10px_rgba(99,102,241,0.9)]" />
                    </div>

                    {queueState === "searching" && (
                      <span className="absolute h-28 w-28 animate-ping rounded-full bg-violet-500/20" />
                    )}

                    <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-violet-400/45 bg-gradient-to-br from-indigo-500/30 via-violet-600/30 to-emerald-500/20 text-white shadow-glow-violet">
                      {queueState === "searching" ? (
                        <Radio className="h-8 w-8 animate-pulse text-violet-200" />
                      ) : (
                        <Headphones className="h-8 w-8 text-violet-200" />
                      )}
                    </div>
                  </div>

                  <div className="relative w-full space-y-3">
                    <div>
                      <h1 className="text-xl font-bold tracking-tight text-white">
                        {queueState === "searching"
                          ? "Waiting in the Lobby"
                          : "Ready for a Blind-Vibe Match"}
                      </h1>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {queueState === "searching"
                          ? "Searching online students..."
                          : scope === "MY_CAMPUS"
                          ? `Audio-first 1-on-1 matching inside ${profile.university_name}`
                          : scope === "CROSS_COLLEGE"
                          ? `Audio-first matching across colleges (${
                              crossCollegeRegion === "CITY"
                                ? profile.city
                                : "Global"
                            })`
                          : "Audio-first matching across the Open Lounge worldwide"}
                      </p>
                    </div>

                    {isSelectedScopeDisabled ? (
                      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-200">
                        {scope === "OPEN_LOUNGE"
                          ? "Open Lounge matchmaking is temporarily paused by moderation."
                          : "Student Lounge matchmaking is temporarily paused by moderation."}
                      </div>
                    ) : queueState === "idle" ? (
                      <button
                        type="button"
                        onClick={() => joinQueue(scope, crossCollegeRegion)}
                        className="uiverse-glow-btn inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 px-6 py-3.5 text-sm font-bold text-white"
                      >
                        <Headphones className="h-4.5 w-4.5" />
                        <span>Start Blind-Vibe Audio Chat</span>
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

                    {/* Interactive Icebreaker Preview Box */}
                    {showIcebreaker && (
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3 text-left">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-violet-300">
                            <Flame className="h-3.5 w-3.5 text-amber-400" />
                            Icebreaker Preview
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setIcebreakerIdx(
                                (prev) => (prev + 1) % LOBBY_ICEBREAKERS.length
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 transition hover:text-white"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Shuffle
                          </button>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                          &ldquo;{LOBBY_ICEBREAKERS[icebreakerIdx]}&rdquo;
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Right: Active Campus Lounges Preview & Friends Online */}
                <section className="flex flex-col gap-4 lg:col-span-3">
                  <div className="glass-panel rounded-3xl p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        Active Campus Lounges
                      </h2>
                      <Link
                        href="/lounges"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-300 hover:text-white"
                      >
                        All
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>

                    <div className="space-y-2.5">
                      {PREVIEW_LOUNGES.map((lounge) => (
                        <Link
                          key={lounge.id}
                          href="/lounges"
                          className="uiverse-card-hover block rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-white">
                              {lounge.title}
                            </span>
                            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              {lounge.active}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                            <span>{lounge.category}</span>
                            <span className="inline-flex items-center gap-1 text-violet-300">
                              Join <ArrowRight className="h-2.5 w-2.5" />
                            </span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>

                  {/* Quick Friends Online Avatars Card */}
                  <div className="glass-panel rounded-3xl p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        Friends Online
                      </h2>
                      <button
                        type="button"
                        onClick={() => setIsDrawerOpen(true)}
                        className="text-[11px] font-semibold text-indigo-300 hover:text-white xl:hidden"
                      >
                        Open Vaults
                      </button>
                    </div>

                    {friendships.filter((f) => f.status === "ACCEPTED")
                      .length === 0 ? (
                      <p className="text-xs leading-relaxed text-slate-400">
                        Add peers during a 1-on-1 match to see them online here.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {friendships
                          .filter((f) => f.status === "ACCEPTED")
                          .slice(0, 6)
                          .map((f) => {
                            const live =
                              onlineUserSet.has(f.peer.id) || f.peer.is_online;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => setActiveVaultFriendshipId(f.id)}
                                title={`Open Vault with ${f.peer.full_name}`}
                                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-indigo-500/30 to-violet-500/30 text-xs font-bold text-white transition hover:border-violet-400"
                              >
                                {f.peer.full_name.slice(0, 2).toUpperCase()}
                                <span
                                  className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#16142C] ${
                                    live ? "bg-emerald-400" : "bg-slate-600"
                                  }`}
                                />
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}
        </main>

        <FriendsDrawer
          currentUserId={profile.id}
          friendships={friendships}
          onlineUserIds={onlineUserIds}
          isOpenMobile={isDrawerOpen}
          onCloseMobile={() => setIsDrawerOpen(false)}
          onRespondToRequest={handleRespondToRequest}
          onOpenFriendVault={(friend) => setActiveVaultFriendshipId(friend.id)}
        />
      </div>

      {/* Bottom Floating Uiverse Glass Dock (Page 1 Lobby Mode) */}
      {queueState !== "matched" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
          <div className="glass-dock pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-2 sm:gap-3 sm:px-4">
            <button
              type="button"
              onClick={() => setIsPreviewMicMuted((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                isPreviewMicMuted
                  ? "bg-amber-500/20 text-amber-200"
                  : "bg-white/[0.06] text-slate-200 hover:bg-white/[0.1]"
              }`}
            >
              {isPreviewMicMuted ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4 text-emerald-400" />
              )}
              <span className="hidden sm:inline">
                {isPreviewMicMuted ? "Muted" : "Mute"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsPreviewCamOn((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                isPreviewCamOn
                  ? "bg-violet-500/25 text-white"
                  : "bg-white/[0.06] text-slate-200 hover:bg-white/[0.1]"
              }`}
            >
              {isPreviewCamOn ? (
                <Camera className="h-4 w-4 text-emerald-300" />
              ) : (
                <CameraOff className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Camera</span>
            </button>

            <button
              type="button"
              onClick={() => setShowIcebreaker((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                showIcebreaker
                  ? "bg-indigo-500/25 text-indigo-200"
                  : "bg-white/[0.06] text-slate-200 hover:bg-white/[0.1]"
              }`}
            >
              <Flame className="h-4 w-4 text-amber-400" />
              <span className="hidden sm:inline">Icebreakers</span>
            </button>

            <button
              type="button"
              onClick={cycleMatchScope}
              disabled={isOpenGuest || queueState === "searching"}
              title="Cycle match scope preference"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-violet-400/40 disabled:opacity-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-violet-300" />
              <span className="hidden md:inline">
                {scope === "MY_CAMPUS"
                  ? "My Campus"
                  : scope === "CROSS_COLLEGE"
                  ? "Cross-College"
                  : "Open Lounge"}
              </span>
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
              <span>
                {queueState === "searching" ? "Leave Lobby" : "Leave Lobby"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Global Incoming Direct Call Banner when Friend Vault modal is closed */}
      {directCall.status === "incoming_ringing" &&
        directCall.friendshipId &&
        directCall.peer &&
        activeVaultFriendshipId !== directCall.friendshipId && (
          <div className="glass-panel-strong fixed bottom-20 right-4 z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-emerald-500/40 p-4 shadow-2xl">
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
    </div>
  );
}
