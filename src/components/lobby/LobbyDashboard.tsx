"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Globe2,
  GraduationCap,
  Headphones,
  LogOut,
  MapPin,
  PhoneIncoming,
  Radar,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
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
import { BrandMark } from "@/components/ui/BrandMark";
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

export function LobbyDashboard({
  profile,
  initialFriendships,
  globalOnlineCount,
  initialRuntimeSettings,
}: LobbyDashboardProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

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
  const [isSigningOut, setIsSigningOut] = useState(false);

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

  const handleSignOut = async () => {
    setIsSigningOut(true);
    leaveRoom();
    await supabase
      .from("profiles")
      .update({ is_online: false })
      .eq("id", profile.id);
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark size="sm" />
            {isVerifiedStudent ? (
              <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Verified &bull; {profile.university_name}
                </span>
              </div>
            ) : (
              <div className="hidden items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300 sm:inline-flex">
                <Globe2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Open Lounge &bull; Everyone</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Live socket online student count */}
            <div
              className="hidden items-center gap-1.5 rounded-full border border-slate-800 bg-surface px-3 py-1.5 text-xs font-medium text-slate-300 md:inline-flex"
              title={
                isConnected
                  ? "Connected to real-time matchmaking"
                  : "Connecting to matchmaking server"
              }
            >
              {isConnected ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>
                {onlineCount} {onlineCount === 1 ? "peer" : "peers"} live
              </span>
            </div>

            {/* Online status indicator */}
            <button
              type="button"
              onClick={handleToggleOnline}
              title="Toggle your online visibility"
              className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-700"
            >
              <span className="relative flex h-2 w-2">
                {isOnline && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    isOnline ? "bg-emerald-400" : "bg-slate-500"
                  }`}
                />
              </span>
              <span>{isOnline ? "Online" : "Away"}</span>
            </button>

            {/* Admin console quick link (admins only) */}
            {profile.role === "ADMIN" && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                <span>Admin</span>
              </Link>
            )}

            {/* Mobile Friends Drawer Trigger */}
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="relative inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800 lg:hidden"
            >
              <Users className="h-4 w-4 text-indigo-400" />
              <span className="hidden sm:inline">Friends</span>
              {pendingIncomingCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-500 px-1 text-[10px] font-bold text-white">
                  {pendingIncomingCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={isSigningOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>

        {/* Mobile verified college / Open Lounge + online bar */}
        <div className="flex items-center justify-between border-t border-slate-800/70 px-4 py-2 sm:hidden">
          {isVerifiedStudent ? (
            <div className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Verified &bull; {profile.university_name}
              </span>
            </div>
          ) : (
            <div className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-indigo-300">
              <Globe2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Open Lounge &bull; Everyone</span>
            </div>
          )}
          <span className="shrink-0 text-[11px] text-slate-400">
            {onlineCount} live
          </span>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="mx-auto flex w-full max-w-7xl flex-1">
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto max-w-2xl space-y-6">
            {connectionError && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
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
              <>
                {/* Scope Toggle Switch */}
                <section className="rounded-3xl border border-slate-800 bg-surface/90 p-2 shadow-lg backdrop-blur">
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
                      className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
                        scope === "MY_CAMPUS"
                          ? "bg-indigo-500 text-white shadow-glow"
                          : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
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
                      className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
                        scope === "CROSS_COLLEGE"
                          ? "bg-emerald-500 text-slate-950 shadow-glow-emerald"
                          : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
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
                      className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-3 text-xs font-semibold transition disabled:opacity-60 sm:text-sm ${
                        scope === "OPEN_LOUNGE"
                          ? "bg-gradient-to-r from-indigo-500 to-emerald-500 text-white shadow-glow"
                          : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                      }`}
                    >
                      <Users className="h-4 w-4 shrink-0" />
                      <span>Open Lounge (Everyone)</span>
                    </button>
                  </div>

                  {/* City vs Global Sub-toggle when Cross-College is selected */}
                  {scope === "CROSS_COLLEGE" && (
                    <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-canvas/70 px-3 py-2">
                      <span className="text-xs font-medium text-slate-400">
                        Region Filter
                      </span>
                      <div className="inline-flex rounded-xl border border-slate-800 bg-surface p-0.5">
                        <button
                          type="button"
                          disabled={queueState === "searching"}
                          onClick={() => setCrossCollegeRegion("CITY")}
                          className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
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
                          className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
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

                  <div className="flex items-center justify-between px-3 pb-1.5 pt-2.5 text-xs text-slate-400">
                    <span>
                      {scope === "MY_CAMPUS"
                        ? `Matching exclusively within ${profile.university_name}`
                        : scope === "CROSS_COLLEGE"
                        ? crossCollegeRegion === "CITY"
                          ? `Matching across colleges in ${profile.city}`
                          : "Matching with verified college students worldwide"
                        : isOpenGuest
                        ? "Open Lounge — matching with everyone worldwide (verified student rooms require a college email)"
                        : "Open Lounge — matching with everyone worldwide, including non-student guests"}
                    </span>
                    <span className="shrink-0 font-medium text-emerald-400">
                      {onlineCount} online
                    </span>
                  </div>
                </section>

                {/* Primary Audio Chat Hero Card */}
                <section className="relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-b from-surface-elevated/90 to-surface p-6 shadow-2xl sm:p-8">
                  <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-indigo-500/15 blur-3xl" />
                  <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl" />

                  <div className="relative space-y-6 text-center">
                    <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Vibe Tag: {profile.vibe_intent}</span>
                    </div>

                    {queueState === "idle" ? (
                      <>
                        <div className="space-y-2">
                          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                            Jump into a spontaneous 1-on-1 voice chat
                          </h1>
                          <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-400">
                            {scope === "MY_CAMPUS"
                              ? `Start audio-first with a verified ${profile.university_name} peer.`
                              : scope === "CROSS_COLLEGE"
                              ? `Start audio-first with a verified ${
                                  crossCollegeRegion === "CITY"
                                    ? `${profile.city} college`
                                    : "global college"
                                } peer.`
                              : "Start audio-first with anyone in the Open Lounge worldwide."}{" "}
                            Chat live and swap friend requests if you click.
                          </p>
                        </div>

                        <div className="pt-2">
                          {isSelectedScopeDisabled ? (
                            <div className="mx-auto max-w-md rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-200">
                              {scope === "OPEN_LOUNGE"
                                ? "Open Lounge matchmaking is temporarily paused by moderation."
                                : "Student Lounge matchmaking is temporarily paused by moderation."}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                joinQueue(scope, crossCollegeRegion)
                              }
                              className="group inline-flex w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-indigo-500 via-indigo-500 to-emerald-500 px-6 py-4 text-base font-bold text-white shadow-glow transition hover:brightness-110 active:scale-[0.99] sm:w-auto sm:min-w-[320px]"
                            >
                              <Headphones className="h-5 w-5 transition group-hover:scale-110" />
                              <span>Start Blind-Vibe Audio Chat</span>
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      /* Pulsing Radar Searching State */
                      <div className="space-y-6 py-3">
                        <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-500/25" />
                          <span className="absolute inline-flex h-16 w-16 animate-pulse rounded-full bg-emerald-500/20" />
                          <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-indigo-400/50 bg-surface text-indigo-300 shadow-glow">
                            <Radar className="h-7 w-7 animate-spin" />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <h2 className="text-xl font-bold text-white">
                            {scope === "OPEN_LOUNGE"
                              ? "Scanning Open Lounge..."
                              : "Scanning for a verified peer..."}
                          </h2>
                          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-400">
                            Searching{" "}
                            <span className="font-semibold text-slate-200">
                              {scope === "MY_CAMPUS"
                                ? `${profile.university_name} Only`
                                : scope === "CROSS_COLLEGE"
                                ? crossCollegeRegion === "CITY"
                                  ? `Cross-College (${profile.city})`
                                  : "Cross-College (Global)"
                                : "Open Lounge (Everyone)"}
                            </span>
                            . Hang tight — we&apos;ll pair you automatically as
                            soon as someone joins.
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={cancelQueue}
                          className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-5 py-2.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                        >
                          <X className="h-4 w-4" />
                          Cancel Search
                        </button>
                      </div>
                    )}
                  </div>
                </section>

                {/* Student Card Summary */}
                <section className="rounded-3xl border border-slate-800/90 bg-surface/80 p-5 backdrop-blur">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-semibold text-white">
                          {profile.full_name}
                        </h2>
                        <span className="text-xs text-slate-400">
                          @{profile.username}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                        {isVerifiedStudent && profile.major_or_stream ? (
                          <span className="inline-flex items-center gap-1">
                            <GraduationCap className="h-3.5 w-3.5 text-indigo-400" />
                            {profile.major_or_stream}
                            {profile.graduation_year
                              ? ` · Class of ${profile.graduation_year}`
                              : ""}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-indigo-300">
                            <Globe2 className="h-3.5 w-3.5" />
                            Open Lounge Member
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                          {profile.city}, {profile.country}
                        </span>
                      </div>
                    </div>

                    <span className="self-start rounded-full border border-slate-700 bg-canvas px-3 py-1 text-xs font-medium text-slate-300 sm:self-center">
                      {BRAND_CONFIG.name} Member
                    </span>
                  </div>

                  {profile.interests.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800/80 pt-4">
                      {profile.interests.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-200"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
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

      {/* Global Incoming Direct Call Banner when Friend Vault modal is closed */}
      {directCall.status === "incoming_ringing" &&
        directCall.friendshipId &&
        directCall.peer &&
        activeVaultFriendshipId !== directCall.friendshipId && (
          <div className="fixed bottom-4 right-4 z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-emerald-500/40 bg-surface p-4 shadow-2xl">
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
                    className="flex-1 rounded-xl border border-slate-700 bg-canvas px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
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
