"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Calendar,
  CalendarDays,
  Check,
  Clock,
  Film,
  Gamepad2,
  Loader2,
  MapPin,
  Mic2,
  Plus,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { DormRoomHeader } from "@/components/layout/DormRoomHeader";
import { createClient } from "@/lib/supabase/client";
import type { CampusEventRecord, Profile } from "@/types/database";

type EventFilter = "Today" | "This Week" | "My RSVPs" | "Calendar";

const EVENT_CATEGORIES = ["Social", "Study", "Music", "Movie", "Gaming"] as const;

interface EventsHubProps {
  profile: Profile;
  initialEvents: CampusEventRecord[];
  initialOnlineCount: number;
  pendingFriendCount: number;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] ?? "ST").slice(0, 2).toUpperCase();
}

function formatCountdownFromNow(targetIso: string, nowMs: number): string {
  const diffMs = Date.parse(targetIso) - nowMs;
  if (Number.isNaN(diffMs)) return "";
  if (diffMs <= 0) return "Live / Started";

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m`;
  }
  return `${String(hours).padStart(2, "0")}h : ${String(minutes).padStart(2, "0")}m : ${String(seconds).padStart(2, "0")}s`;
}

function formatEventDateBadge(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) return "Today";
  return d.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatEventTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function getCategoryIcon(category: string) {
  switch (category.toLowerCase()) {
    case "movie":
      return <Film className="h-5 w-5 text-indigo-200" />;
    case "music":
      return <Mic2 className="h-5 w-5 text-violet-200" />;
    case "gaming":
      return <Gamepad2 className="h-5 w-5 text-purple-200" />;
    case "study":
      return <Sparkles className="h-5 w-5 text-emerald-200" />;
    default:
      return <Users className="h-5 w-5 text-indigo-200" />;
  }
}

export function EventsHub({
  profile,
  initialEvents,
  initialOnlineCount,
  pendingFriendCount,
}: EventsHubProps) {
  const supabase = useMemo(() => createClient(), []);
  const isAdmin = profile.role === "ADMIN";

  const [events, setEvents] = useState<CampusEventRecord[]>(initialEvents);
  const [activeFilter, setActiveFilter] = useState<EventFilter>("Today");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [busyRsvpId, setBusyRsvpId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin Create Event Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [hostLabel, setHostLabel] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [category, setCategory] = useState<string>("Social");
  const [startsAt, setStartsAt] = useState("");
  const [maxSpots, setMaxSpots] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [notice]);

  const myRsvpCount = useMemo(
    () => events.filter((ev) => ev.has_rsvped).length,
    [events]
  );

  const filteredEvents = useMemo(() => {
    const now = new Date(nowMs);
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const endOfToday = startOfToday + 24 * 60 * 60 * 1000;
    const endOfWeek = startOfToday + 7 * 24 * 60 * 60 * 1000;

    if (activeFilter === "Today") {
      return events.filter((ev) => {
        const ts = Date.parse(ev.starts_at);
        return !Number.isNaN(ts) && ts >= startOfToday && ts < endOfToday;
      });
    }

    if (activeFilter === "This Week") {
      return events.filter((ev) => {
        const ts = Date.parse(ev.starts_at);
        return !Number.isNaN(ts) && ts >= startOfToday && ts <= endOfWeek;
      });
    }

    if (activeFilter === "My RSVPs") {
      return events.filter((ev) => ev.has_rsvped);
    }

    return events;
  }, [activeFilter, events, nowMs]);

  // Featured hero event: strictly the next real upcoming event matching the active view
  const featuredEvent = useMemo(() => {
    if (filteredEvents.length === 0) return null;
    const upcoming = filteredEvents.find(
      (ev) => Date.parse(ev.starts_at) >= nowMs
    );
    return upcoming ?? filteredEvents[0];
  }, [filteredEvents, nowMs]);

  const calendarGroups = useMemo(() => {
    const map = new Map<string, CampusEventRecord[]>();
    for (const ev of filteredEvents) {
      const d = new Date(ev.starts_at);
      const key = Number.isNaN(d.getTime())
        ? "Scheduled"
        : d.toLocaleDateString([], {
            weekday: "long",
            month: "short",
            day: "numeric",
          });
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filteredEvents]);

  const handleToggleRsvp = async (ev: CampusEventRecord) => {
    setErrorMsg(null);
    setBusyRsvpId(ev.id);

    try {
      if (ev.has_rsvped) {
        const { error } = await supabase
          .from("event_rsvps")
          .delete()
          .eq("event_id", ev.id)
          .eq("user_id", profile.id);

        if (error) {
          setErrorMsg(error.message);
          return;
        }

        setEvents((prev) =>
          prev.map((item) =>
            item.id !== ev.id
              ? item
              : {
                  ...item,
                  has_rsvped: false,
                  attendees: item.attendees.filter(
                    (a) => a.user_id !== profile.id
                  ),
                }
          )
        );
        setNotice(`Removed RSVP for ${ev.title}.`);
      } else {
        if (
          ev.max_spots !== null &&
          ev.attendees.length >= ev.max_spots
        ) {
          setErrorMsg("This event has reached its capacity.");
          return;
        }

        const { error } = await supabase.from("event_rsvps").insert({
          event_id: ev.id,
          user_id: profile.id,
        });

        if (error) {
          setErrorMsg(error.message);
          return;
        }

        setEvents((prev) =>
          prev.map((item) => {
            if (item.id !== ev.id) return item;
            if (item.attendees.some((a) => a.user_id === profile.id)) {
              return { ...item, has_rsvped: true };
            }
            return {
              ...item,
              has_rsvped: true,
              attendees: [
                ...item.attendees,
                {
                  user_id: profile.id,
                  full_name: profile.full_name,
                  created_at: new Date().toISOString(),
                },
              ],
            };
          })
        );
        setNotice(`RSVP confirmed for ${ev.title}.`);
      }
    } finally {
      setBusyRsvpId(null);
    }
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setErrorMsg(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2) {
      setErrorMsg("Event title must be at least 2 characters.");
      return;
    }

    if (!startsAt) {
      setErrorMsg("Please select a start date and time.");
      return;
    }

    const parsedStartsAt = new Date(startsAt);
    if (Number.isNaN(parsedStartsAt.getTime())) {
      setErrorMsg("Invalid start date/time.");
      return;
    }

    let parsedMaxSpots: number | null = null;
    if (maxSpots.trim()) {
      const n = Number.parseInt(maxSpots.trim(), 10);
      if (!Number.isFinite(n) || n <= 0) {
        setErrorMsg("Max spots must be a positive whole number.");
        return;
      }
      parsedMaxSpots = n;
    }

    setIsCreating(true);
    try {
      const { data, error } = await supabase
        .from("campus_events")
        .insert({
          title: trimmedTitle,
          host_label: hostLabel.trim() || null,
          description: description.trim() || null,
          location: location.trim() || null,
          category: category.trim() || "Social",
          starts_at: parsedStartsAt.toISOString(),
          max_spots: parsedMaxSpots,
          created_by: profile.id,
        })
        .select(
          "id, title, host_label, description, location, category, starts_at, max_spots, created_by, created_at"
        )
        .single();

      if (error || !data) {
        setErrorMsg(error?.message || "Could not create event.");
        return;
      }

      const created: CampusEventRecord = {
        id: data.id as string,
        title: data.title as string,
        host_label: (data.host_label as string | null) ?? null,
        description: (data.description as string | null) ?? null,
        location: (data.location as string | null) ?? null,
        category: (data.category as string) || "Social",
        starts_at: data.starts_at as string,
        max_spots:
          typeof data.max_spots === "number" ? data.max_spots : null,
        created_by: (data.created_by as string | null) ?? profile.id,
        created_at: data.created_at as string,
        attendees: [],
        has_rsvped: false,
      };

      setEvents((prev) =>
        [...prev, created].sort(
          (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)
        )
      );
      setTitle("");
      setHostLabel("");
      setDescription("");
      setLocation("");
      setCategory("Social");
      setStartsAt("");
      setMaxSpots("");
      setIsCreateOpen(false);
      setNotice(`Created "${created.title}".`);
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (!isAdmin) return;
    setErrorMsg(null);
    setBusyDeleteId(eventId);
    try {
      const { error } = await supabase
        .from("campus_events")
        .delete()
        .eq("id", eventId);

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      setEvents((prev) => prev.filter((item) => item.id !== eventId));
      setNotice("Event deleted.");
    } finally {
      setBusyDeleteId(null);
    }
  };

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col text-slate-100">
      <DormRoomHeader
        profile={profile}
        onlineCount={initialOnlineCount}
        isSocketConnected
        pendingFriendCount={pendingFriendCount}
      />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        {(notice || errorMsg) && (
          <div
            className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs font-medium ${
              errorMsg
                ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
                : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
            }`}
          >
            <span>{errorMsg || notice}</span>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setErrorMsg(null);
              }}
              className="opacity-75 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Top Header + Filters Bar */}
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Campus Events
            </h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Upcoming hangouts and sessions hosted on DormRoom.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-white/[0.07] bg-[#131126]/80 p-1 backdrop-blur-xl">
              {(
                ["Today", "This Week", "My RSVPs", "Calendar"] as EventFilter[]
              ).map((tab) => {
                const isActive = activeFilter === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveFilter(tab)}
                    className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                      isActive
                        ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-glow"
                        : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {tab === "Calendar" && (
                      <CalendarDays className="h-3.5 w-3.5" />
                    )}
                    <span>{tab}</span>
                    {tab === "My RSVPs" && (
                      <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px]">
                        {myRsvpCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="uiverse-glow-btn inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+ Create Event</span>
              </button>
            )}
          </div>
        </section>

        {/* Empty State (Hidden Hero Banner) OR Real Featured Event + Real Grid/Calendar */}
        {filteredEvents.length === 0 ? (
          <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-white/[0.07] bg-[#131126]/70 p-12 text-center backdrop-blur-xl">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.04] text-violet-300">
              <Calendar className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-white">
              No campus events scheduled yet
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
              Check back when an admin posts an upcoming event.
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="uiverse-glow-btn mt-5 inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-2.5 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                <span>+ Create Event</span>
              </button>
            )}
          </section>
        ) : (
          <>
            {/* Featured Real Upcoming Event Hero Card */}
            {featuredEvent && activeFilter !== "Calendar" && (
              <section className="relative overflow-hidden rounded-[2rem] border border-white/[0.07] bg-[#131126]/85 p-6 backdrop-blur-xl sm:p-8">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-violet-600/20 blur-3xl"
                />

                <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-3 py-1 text-[11px] font-semibold text-violet-200">
                        {featuredEvent.category}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        {featuredEvent.max_spots !== null
                          ? `${featuredEvent.attendees.length}/${featuredEvent.max_spots} attending`
                          : `${featuredEvent.attendees.length} attending`}
                      </span>
                    </div>

                    <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                      {featuredEvent.title}
                    </h2>

                    {featuredEvent.description && (
                      <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                        {featuredEvent.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-300">
                      <span className="inline-flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-black/30 px-3.5 py-2">
                        <Clock className="h-3.5 w-3.5 text-indigo-400" />
                        <span className="font-mono font-semibold text-white">
                          {formatCountdownFromNow(featuredEvent.starts_at, nowMs)}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2">
                        <Calendar className="h-3.5 w-3.5 text-violet-300" />
                        {formatEventDateBadge(featuredEvent.starts_at)} &bull;{" "}
                        {formatEventTimeLabel(featuredEvent.starts_at)}
                      </span>

                      {featuredEvent.location && (
                        <span className="inline-flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2">
                          <MapPin className="h-3.5 w-3.5 text-emerald-300" />
                          {featuredEvent.location}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-start gap-3 lg:items-end">
                    <button
                      type="button"
                      disabled={
                        busyRsvpId === featuredEvent.id ||
                        (featuredEvent.max_spots !== null &&
                          featuredEvent.attendees.length >=
                            featuredEvent.max_spots &&
                          !featuredEvent.has_rsvped)
                      }
                      onClick={() => void handleToggleRsvp(featuredEvent)}
                      className={`inline-flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-bold transition disabled:opacity-50 ${
                        featuredEvent.has_rsvped
                          ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200 shadow-glow-emerald"
                          : "uiverse-glow-btn bg-gradient-to-r from-indigo-500 to-violet-500 text-white"
                      }`}
                    >
                      {busyRsvpId === featuredEvent.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : featuredEvent.has_rsvped ? (
                        <Check className="h-4 w-4" />
                      ) : null}
                      <span>
                        {featuredEvent.has_rsvped ? "RSVP'd" : "RSVP"}
                      </span>
                    </button>

                    {featuredEvent.attendees.length > 0 && (
                      <div className="flex items-center gap-2">
                        <div className="flex -space-x-2">
                          {featuredEvent.attendees.slice(0, 5).map((att) => (
                            <span
                              key={att.user_id}
                              title={att.full_name}
                              className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#131126] bg-indigo-500/40 text-[10px] font-bold text-white"
                            >
                              {getInitials(att.full_name)}
                            </span>
                          ))}
                        </div>
                        {featuredEvent.attendees.length > 5 && (
                          <span className="text-[11px] text-slate-400">
                            +{featuredEvent.attendees.length - 5}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Calendar View OR Event Cards Grid */}
            {activeFilter === "Calendar" ? (
              <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {calendarGroups.map(([dateHeading, items]) => (
                  <div
                    key={dateHeading}
                    className="flex flex-col gap-3 rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-5 backdrop-blur-xl"
                  >
                    <div className="border-b border-white/[0.07] pb-3">
                      <p className="text-sm font-bold text-white">
                        {dateHeading}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {items.length} scheduled event
                        {items.length === 1 ? "" : "s"}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-indigo-300">
                              {formatEventTimeLabel(item.starts_at)} &bull;{" "}
                              {item.category}
                            </p>
                            <p className="truncate text-sm font-semibold text-white">
                              {item.title}
                            </p>
                            {item.location && (
                              <p className="truncate text-xs text-slate-400">
                                {item.location}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={busyRsvpId === item.id}
                            onClick={() => void handleToggleRsvp(item)}
                            className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold transition ${
                              item.has_rsvped
                                ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                                : "border border-white/10 bg-white/[0.05] text-white hover:border-violet-400/40"
                            }`}
                          >
                            {item.has_rsvped ? "RSVP'd" : "RSVP"}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            ) : (
              <section className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filteredEvents.map((ev) => {
                  const visibleAttendees = ev.attendees.slice(0, 4);
                  const overflowCount = Math.max(
                    0,
                    ev.attendees.length - visibleAttendees.length
                  );
                  const isFull =
                    ev.max_spots !== null &&
                    ev.attendees.length >= ev.max_spots &&
                    !ev.has_rsvped;

                  return (
                    <article
                      key={ev.id}
                      className="uiverse-card-hover flex flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.07] bg-[#131126]/75 backdrop-blur-xl"
                    >
                      <div className="space-y-3 p-5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-200">
                            {formatEventDateBadge(ev.starts_at)} &bull;{" "}
                            {formatEventTimeLabel(ev.starts_at)}
                          </span>

                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-medium text-slate-200">
                              {ev.category}
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                disabled={busyDeleteId === ev.id}
                                onClick={() => void handleDeleteEvent(ev.id)}
                                title="Delete event"
                                className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
                            {getCategoryIcon(ev.category)}
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-base font-bold text-white">
                              {ev.title}
                            </h3>
                            {ev.host_label && (
                              <p className="mt-0.5 text-[11px] font-medium text-indigo-300">
                                {ev.host_label}
                              </p>
                            )}
                          </div>
                        </div>

                        {ev.description && (
                          <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                            {ev.description}
                          </p>
                        )}

                        {ev.location && (
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                            <span className="truncate">{ev.location}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-white/[0.07] px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          {visibleAttendees.length > 0 && (
                            <div className="flex -space-x-2">
                              {visibleAttendees.map((att) => (
                                <span
                                  key={att.user_id}
                                  title={att.full_name}
                                  className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#131126] bg-indigo-500/40 text-[10px] font-bold text-white"
                                >
                                  {getInitials(att.full_name)}
                                </span>
                              ))}
                              {overflowCount > 0 && (
                                <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#131126] bg-white/10 text-[10px] font-semibold text-slate-300">
                                  +{overflowCount}
                                </span>
                              )}
                            </div>
                          )}

                          <span className="text-[11px] text-slate-400">
                            {ev.max_spots !== null
                              ? `${ev.attendees.length}/${ev.max_spots} spots`
                              : `${ev.attendees.length} attending`}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={busyRsvpId === ev.id || isFull}
                          onClick={() => void handleToggleRsvp(ev)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
                            ev.has_rsvped
                              ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200 shadow-glow-emerald"
                              : "uiverse-glow-btn bg-gradient-to-r from-indigo-500 to-violet-500 text-white"
                          }`}
                        >
                          {busyRsvpId === ev.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : ev.has_rsvped ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : null}
                          <span>
                            {isFull
                              ? "Full"
                              : ev.has_rsvped
                              ? "RSVP'd"
                              : "RSVP"}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}
      </main>

      {/* Admin Create Event Modal */}
      {isAdmin && isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Create Campus Event"
        >
          <div className="glass-panel-strong w-full max-w-lg rounded-3xl border border-white/[0.08] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">
                  Create Campus Event
                </h2>
                <p className="text-[11px] text-slate-400">
                  Publishes directly to public.campus_events
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateEvent(e)} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Event title"
                  maxLength={120}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Starts At *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#141229] px-3.5 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#141229] px-3.5 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
                  >
                    {EVENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Host Label (Optional)
                  </label>
                  <input
                    type="text"
                    value={hostLabel}
                    onChange={(e) => setHostLabel(e.target.value)}
                    placeholder="Club or host name"
                    maxLength={80}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Max Spots (Optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxSpots}
                    onChange={(e) => setMaxSpots(e.target.value)}
                    placeholder="Unlimited if blank"
                    className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Location (Optional)
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Room, quad, or voice lounge"
                  maxLength={120}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Description (Optional)
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What to expect at this event..."
                  maxLength={400}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="uiverse-glow-btn inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
                >
                  {isCreating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Publish Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
