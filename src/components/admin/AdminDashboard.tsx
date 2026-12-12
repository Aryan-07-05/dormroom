"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  FileWarning,
  Globe2,
  Loader2,
  Lock,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  UserCheck,
  Users,
  Video,
  VideoOff,
  XCircle,
} from "lucide-react";
import type { AdminActorProfile } from "@/lib/admin-auth";
import type {
  AdminAuditLogRecord,
  AdminLiveRoomSummary,
  AdminReportRecord,
  AppRuntimeSettings,
  Profile,
} from "@/types/database";
import { BrandMark } from "@/components/ui/BrandMark";

type AdminTab = "rooms" | "users" | "reports" | "settings";

interface OverviewData {
  counts: {
    totalUsers: number;
    restrictedUsers: number;
    openReports: number;
    onlineCount: number | null;
    activeRoomsCount: number | null;
  };
  settings: AppRuntimeSettings;
  socketConnected: boolean;
  socketError: string | null;
}

interface AdminDashboardProps {
  admin: AdminActorProfile;
  initialOverview: OverviewData;
  initialRooms: AdminLiveRoomSummary[];
}

export function AdminDashboard({
  admin,
  initialOverview,
  initialRooms,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>("rooms");
  const [overview, setOverview] = useState<OverviewData>(initialOverview);
  const [rooms, setRooms] = useState<AdminLiveRoomSummary[]>(initialRooms);
  const [users, setUsers] = useState<Profile[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [reports, setReports] = useState<AdminReportRecord[]>([]);
  const [reportFilter, setReportFilter] = useState<
    "ALL" | "OPEN" | "RESOLVED" | "DISMISSED"
  >("OPEN");
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);

  const [loadingTab, setLoadingTab] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/admin/overview", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as OverviewData;
      setOverview(data);
    }
  }, []);

  const loadRooms = useCallback(async () => {
    setLoadingTab(true);
    try {
      const res = await fetch("/api/admin/rooms", { cache: "no-store" });
      const data = (await res.json()) as {
        rooms?: AdminLiveRoomSummary[];
        socketConnected?: boolean;
        error?: string;
      };
      setRooms(data.rooms ?? []);
      if (data.error && !data.socketConnected) {
        setOverview((prev) => ({
          ...prev,
          socketConnected: false,
          socketError: data.error ?? null,
        }));
      }
    } finally {
      setLoadingTab(false);
    }
  }, []);

  const loadUsers = useCallback(async (query: string) => {
    setLoadingTab(true);
    try {
      const params = new URLSearchParams({ limit: "50" });
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/admin/users?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { users?: Profile[]; error?: string };
      if (!res.ok) {
        setBannerError(data.error || "Failed to load users.");
        return;
      }
      setUsers(data.users ?? []);
    } finally {
      setLoadingTab(false);
    }
  }, []);

  const loadReports = useCallback(async (status: string) => {
    setLoadingTab(true);
    try {
      const params = new URLSearchParams();
      if (status !== "ALL") params.set("status", status);
      const res = await fetch(`/api/admin/reports?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        reports?: AdminReportRecord[];
        error?: string;
      };
      if (!res.ok) {
        setBannerError(data.error || "Failed to load reports.");
        return;
      }
      setReports(data.reports ?? []);
    } finally {
      setLoadingTab(false);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    setLoadingTab(true);
    try {
      const res = await fetch("/api/admin/audit-logs", { cache: "no-store" });
      const data = (await res.json()) as {
        logs?: AdminAuditLogRecord[];
        error?: string;
      };
      if (!res.ok) {
        setBannerError(data.error || "Failed to load audit logs.");
        return;
      }
      setAuditLogs(data.logs ?? []);
    } finally {
      setLoadingTab(false);
    }
  }, []);

  useEffect(() => {
    setBannerError(null);
    if (activeTab === "rooms") {
      void loadRooms();
    } else if (activeTab === "users") {
      void loadUsers(userSearch);
    } else if (activeTab === "reports") {
      void loadReports(reportFilter);
    } else if (activeTab === "settings") {
      void loadAuditLogs();
    }
  }, [
    activeTab,
    loadRooms,
    loadUsers,
    loadReports,
    loadAuditLogs,
    reportFilter,
    userSearch,
  ]);

  const handleRefreshAll = async () => {
    setBannerError(null);
    setBannerSuccess(null);
    await loadOverview();
    if (activeTab === "rooms") await loadRooms();
    if (activeTab === "users") await loadUsers(userSearch);
    if (activeTab === "reports") await loadReports(reportFilter);
    if (activeTab === "settings") await loadAuditLogs();
  };

  const handleRoomAction = async (
    action: "kick_user" | "close_room",
    targetId: string
  ) => {
    setBannerError(null);
    setBannerSuccess(null);
    setBusyKey(`${action}:${targetId}`);
    try {
      const res = await fetch("/api/admin/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "kick_user"
            ? { action, userId: targetId }
            : { action, roomId: targetId }
        ),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerError(data.error || "Failed to execute room action.");
        return;
      }
      setBannerSuccess(
        action === "kick_user"
          ? "User disconnected from active session."
          : "Live room closed."
      );
      await Promise.all([loadRooms(), loadOverview()]);
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateUser = async (
    userId: string,
    payload: {
      is_banned?: boolean;
      suspended_until?: string | null;
      is_verified?: boolean;
      reason?: string;
    },
    successLabel: string
  ) => {
    setBannerError(null);
    setBannerSuccess(null);
    setBusyKey(`user:${userId}`);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { user?: Profile; error?: string };
      if (!res.ok) {
        setBannerError(data.error || "Failed to update user.");
        return;
      }
      if (data.user) {
        setUsers((prev) =>
          prev.map((item) => (item.id === userId ? data.user! : item))
        );
      }
      setBannerSuccess(successLabel);
      await loadOverview();
    } finally {
      setBusyKey(null);
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: "RESOLVED" | "DISMISSED",
    banUser: boolean
  ) => {
    setBannerError(null);
    setBannerSuccess(null);
    setBusyKey(`report:${reportId}`);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, banUser }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerError(data.error || "Failed to update report.");
        return;
      }
      setBannerSuccess(
        banUser
          ? "Report resolved and reported user banned."
          : `Report marked ${status.toLowerCase()}.`
      );
      await Promise.all([loadReports(reportFilter), loadOverview()]);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleSetting = async (
    key:
      | "open_lounge_enabled"
      | "student_lounge_enabled"
      | "video_unlock_enabled",
    nextVal: boolean
  ) => {
    setBannerError(null);
    setBannerSuccess(null);
    setBusyKey(`setting:${key}`);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: nextVal }),
      });
      const data = (await res.json()) as {
        settings?: AppRuntimeSettings;
        socketSynced?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setBannerError(data.error || "Failed to update runtime settings.");
        return;
      }
      if (data.settings) {
        setOverview((prev) => ({
          ...prev,
          settings: data.settings!,
        }));
      }
      setBannerSuccess(
        data.socketSynced
          ? "Setting saved and broadcast live to connected peers."
          : "Setting saved to database (Render control plane offline)."
      );
      await loadAuditLogs();
    } finally {
      setBusyKey(null);
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadUsers(userSearch);
  };

  return (
    <div className="bg-campus-grid min-h-screen">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <BrandMark size="sm" />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-200">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              Admin Console
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden text-xs text-slate-400 sm:inline">
              Signed in as{" "}
              <strong className="text-slate-200">@{admin.username}</strong>
            </span>
            <button
              type="button"
              onClick={handleRefreshAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingTab ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link
              href="/lobby"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Lobby
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        {/* Summary Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <div className="rounded-2xl border border-slate-800 bg-surface/90 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Total Accounts</span>
              <Users className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {overview.counts.totalUsers}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-surface/90 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Restricted</span>
              <Ban className="h-4 w-4 text-rose-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {overview.counts.restrictedUsers}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-surface/90 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Open Reports</span>
              <FileWarning className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {overview.counts.openReports}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-surface/90 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Live Rooms / Peers</span>
              <Activity className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {overview.counts.activeRoomsCount !== null
                ? `${overview.counts.activeRoomsCount} / ${
                    overview.counts.onlineCount ?? 0
                  }`
                : "Offline"}
            </p>
          </div>
        </section>

        {/* Feedback Banners */}
        {bannerError && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="text-rose-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}
        {bannerSuccess && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
            <span>{bannerSuccess}</span>
            <button
              type="button"
              onClick={() => setBannerSuccess(null)}
              className="text-emerald-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div
          className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-800 bg-surface/90 p-1.5 sm:grid-cols-4"
          role="tablist"
        >
          {(
            [
              { id: "rooms", label: "Live Rooms", icon: Radio },
              { id: "users", label: "Users", icon: Users },
              { id: "reports", label: "Reports", icon: FileWarning },
              {
                id: "settings",
                label: "Settings & Audit Log",
                icon: Sliders,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                  active
                    ? "bg-indigo-500 text-white shadow-glow"
                    : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: LIVE ROOMS */}
        {activeTab === "rooms" && (
          <section className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-slate-800 bg-surface/80 p-4 text-xs leading-relaxed text-slate-300">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <strong className="text-white">Audio/Video Privacy:</strong>{" "}
                DormRoom P2P media flows directly between browsers. This panel
                shows active room metadata and participant IDs for moderation
                controls (Kick / Close Room) with zero audio or video capture.
              </div>
            </div>

            {!overview.socketConnected && overview.socketError && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                Matchmaking control plane note: {overview.socketError}
              </div>
            )}

            {rooms.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-800 bg-surface/60 p-10 text-center">
                <Radio className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">
                  No active hangout rooms right now
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Matched rooms appear here in real time when two peers connect.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {rooms.map((room) => (
                  <div
                    key={room.roomId}
                    className="rounded-2xl border border-slate-800 bg-surface/95 p-5 shadow-lg"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-slate-400">
                        {room.roomId}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            room.queueType === "open_lounge"
                              ? "border border-indigo-500/30 bg-indigo-500/10 text-indigo-300"
                              : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          }`}
                        >
                          {room.queueType}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-canvas px-2.5 py-0.5 text-[11px] text-slate-300">
                          {room.videoUnlocked ? (
                            <>
                              <Video className="h-3 w-3 text-emerald-400" />
                              Video On
                            </>
                          ) : (
                            <>
                              <VideoOff className="h-3 w-3 text-slate-400" />
                              Audio Only
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2 rounded-xl border border-slate-800/80 bg-canvas/70 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">
                            {room.userAName}
                          </p>
                          <p className="truncate font-mono text-[10px] text-slate-500">
                            {room.userAId}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={
                            busyKey === `kick_user:${room.userAId}` ||
                            room.userAId === admin.id
                          }
                          onClick={() =>
                            handleRoomAction("kick_user", room.userAId)
                          }
                          className="shrink-0 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                        >
                          Kick
                        </button>
                      </div>

                      <div className="h-px bg-slate-800" />

                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">
                            {room.userBName}
                          </p>
                          <p className="truncate font-mono text-[10px] text-slate-500">
                            {room.userBId}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={
                            busyKey === `kick_user:${room.userBId}` ||
                            room.userBId === admin.id
                          }
                          onClick={() =>
                            handleRoomAction("kick_user", room.userBId)
                          }
                          className="shrink-0 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                        >
                          Kick
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-[11px] text-slate-500">
                        Started{" "}
                        {new Date(room.createdAt).toLocaleTimeString()}
                      </span>
                      <button
                        type="button"
                        disabled={busyKey === `close_room:${room.roomId}`}
                        onClick={() =>
                          handleRoomAction("close_room", room.roomId)
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Close Room
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: USERS */}
        {activeTab === "users" && (
          <section className="space-y-4">
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by email, username, or display name..."
                  className="w-full rounded-xl border border-slate-800 bg-surface py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-indigo-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                Search Users
              </button>
            </form>

            {loadingTab ? (
              <div className="flex h-40 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
              </div>
            ) : users.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-surface/60 p-8 text-center text-xs text-slate-400">
                No matching user profiles found.
              </div>
            ) : (
              <div className="space-y-3">
                {users.map((u) => {
                  const isSuspended = Boolean(
                    u.suspended_until && Date.parse(u.suspended_until) > Date.now()
                  );
                  const isSelf = u.id === admin.id;

                  return (
                    <div
                      key={u.id}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-surface/95 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white">
                            {u.full_name}
                          </span>
                          <span className="text-xs text-slate-400">
                            @{u.username}
                          </span>
                          {u.role === "ADMIN" && (
                            <span className="rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                              ADMIN
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              u.account_type === "OPEN_GUEST"
                                ? "border border-indigo-500/30 bg-indigo-500/10 text-indigo-300"
                                : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            }`}
                          >
                            {u.account_type}
                          </span>
                          {u.is_verified && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              <ShieldCheck className="h-3 w-3" />
                              Verified
                            </span>
                          )}
                          {u.is_banned && (
                            <span className="rounded-full border border-rose-500/40 bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                              BANNED
                            </span>
                          )}
                          {!u.is_banned && isSuspended && (
                            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                              Suspended until{" "}
                              {new Date(u.suspended_until!).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-400">
                          {u.email || "No email"} &middot;{" "}
                          {u.university_name || "Open Lounge"} &middot;{" "}
                          <span className="font-mono text-[10px] text-slate-500">
                            {u.id}
                          </span>
                        </p>
                      </div>

                      {!isSelf && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyKey === `user:${u.id}`}
                            onClick={() =>
                              handleUpdateUser(
                                u.id,
                                { is_verified: !u.is_verified },
                                u.is_verified
                                  ? "User marked unverified."
                                  : "User marked verified."
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-canvas px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                          >
                            <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                            {u.is_verified ? "Unverify" : "Verify"}
                          </button>

                          <button
                            type="button"
                            disabled={busyKey === `user:${u.id}`}
                            onClick={() =>
                              handleUpdateUser(
                                u.id,
                                {
                                  suspended_until: isSuspended
                                    ? null
                                    : new Date(
                                        Date.now() + 24 * 60 * 60 * 1000
                                      ).toISOString(),
                                  reason: isSuspended
                                    ? "Suspension cleared"
                                    : "24h moderation suspension",
                                },
                                isSuspended
                                  ? "Suspension cleared."
                                  : "User suspended for 24 hours."
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            {isSuspended ? "Unsuspend" : "Suspend 24h"}
                          </button>

                          <button
                            type="button"
                            disabled={busyKey === `user:${u.id}`}
                            onClick={() =>
                              handleUpdateUser(
                                u.id,
                                {
                                  is_banned: !u.is_banned,
                                  reason: u.is_banned
                                    ? "Ban lifted by admin"
                                    : "Banned by admin",
                                },
                                u.is_banned ? "User unbanned." : "User banned."
                              )
                            }
                            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                              u.is_banned
                                ? "border border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                                : "bg-rose-500 text-white hover:bg-rose-400"
                            }`}
                          >
                            <Ban className="h-3.5 w-3.5" />
                            {u.is_banned ? "Unban" : "Ban"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: REPORTS */}
        {activeTab === "reports" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(["OPEN", "RESOLVED", "DISMISSED", "ALL"] as const).map(
                (status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setReportFilter(status)}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      reportFilter === status
                        ? "bg-indigo-500 text-white"
                        : "border border-slate-800 bg-surface text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {status}
                  </button>
                )
              )}
            </div>

            {loadingTab ? (
              <div className="flex h-40 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
              </div>
            ) : reports.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-surface/60 p-8 text-center text-xs text-slate-400">
                No reports matching this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-2xl border border-slate-800 bg-surface/95 p-5"
                  >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              rep.status === "OPEN"
                                ? "border border-amber-500/35 bg-amber-500/15 text-amber-200"
                                : rep.status === "RESOLVED"
                                ? "border border-emerald-500/35 bg-emerald-500/15 text-emerald-200"
                                : "border border-slate-700 bg-slate-800 text-slate-300"
                            }`}
                          >
                            {rep.status}
                          </span>
                          <span className="text-xs font-semibold text-rose-300">
                            Reason: {rep.reason}
                          </span>
                        </div>

                        <p className="text-xs text-slate-300">
                          <strong>Reported:</strong>{" "}
                          {rep.reported
                            ? `${rep.reported.full_name} (@${rep.reported.username})`
                            : rep.reported_id}{" "}
                          {rep.reported?.is_banned ? "(BANNED)" : ""}
                        </p>
                        <p className="text-xs text-slate-400">
                          <strong>Reporter:</strong>{" "}
                          {rep.reporter
                            ? `${rep.reporter.full_name} (@${rep.reporter.username})`
                            : rep.reporter_id}{" "}
                          &middot; {new Date(rep.created_at).toLocaleString()}
                        </p>
                      </div>

                      {rep.status === "OPEN" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyKey === `report:${rep.id}`}
                            onClick={() =>
                              handleResolveReport(rep.id, "DISMISSED", false)
                            }
                            className="rounded-xl border border-slate-700 bg-canvas px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                          >
                            Dismiss
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `report:${rep.id}`}
                            onClick={() =>
                              handleResolveReport(rep.id, "RESOLVED", false)
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Resolve
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `report:${rep.id}`}
                            onClick={() =>
                              handleResolveReport(rep.id, "RESOLVED", true)
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Resolve &amp; Ban
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: SETTINGS & AUDIT LOG */}
        {activeTab === "settings" && (
          <section className="space-y-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  key: "student_lounge_enabled" as const,
                  title: "Student Lounge",
                  description:
                    "Enable or pause My Campus Only and Cross-College verified student matching.",
                  icon: ShieldCheck,
                  enabled: overview.settings.student_lounge_enabled,
                },
                {
                  key: "open_lounge_enabled" as const,
                  title: "Open Lounge (Everyone)",
                  description:
                    "Enable or pause non-student Open Lounge matchmaking globally.",
                  icon: Globe2,
                  enabled: overview.settings.open_lounge_enabled,
                },
                {
                  key: "video_unlock_enabled" as const,
                  title: "60s Video Reveal",
                  description:
                    "Pause video reveal while keeping Blind-Vibe audio active when Metered TURN 500 MB quota is low.",
                  icon: Video,
                  enabled: overview.settings.video_unlock_enabled,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.key}
                    className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-surface/95 p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 text-indigo-400" />
                          <h3 className="text-sm font-semibold text-white">
                            {item.title}
                          </h3>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.enabled
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {item.enabled ? "Enabled" : "Paused"}
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-400">
                        {item.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busyKey === `setting:${item.key}`}
                      onClick={() =>
                        handleToggleSetting(item.key, !item.enabled)
                      }
                      className={`mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                        item.enabled
                          ? "border border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                          : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                      }`}
                    >
                      {busyKey === `setting:${item.key}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {item.enabled ? "Pause Feature" : "Enable Feature"}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Audit Log */}
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-surface/95">
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Admin Audit Log (Latest 100)
                </h3>
                <span className="text-xs text-slate-500">
                  {auditLogs.length} entries
                </span>
              </div>

              {loadingTab ? (
                <div className="flex h-36 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No admin actions logged yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col justify-between gap-2 px-5 py-3.5 text-xs sm:flex-row sm:items-center"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-300">
                            {log.action}
                          </span>
                          <span className="text-slate-300">
                            by{" "}
                            {log.actor
                              ? `@${log.actor.username}`
                              : log.actor_id}
                          </span>
                          {log.target_id && (
                            <span className="font-mono text-[11px] text-slate-400">
                              &rarr; {log.target_id}
                            </span>
                          )}
                        </div>
                        {log.reason && (
                          <p className="text-slate-400">Reason: {log.reason}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
