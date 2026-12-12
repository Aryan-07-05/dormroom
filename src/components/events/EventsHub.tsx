"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarDays,
  Check,
  Clock,
  Coffee,
  Film,
  Flame,
  Laptop,
  MapPin,
  Mic2,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { DormRoomHeader } from "@/components/layout/DormRoomHeader";
import type { Profile } from "@/types/database";

type EventFilter = "Today" | "This Week" | "My RSVPs" | "Calendar";

interface CampusEventItem {
  id: string;
  title: string;
  category: "Social" | "Movie" | "Study" | "Music";
  filterBucket: "Today" | "This Week";
  dateBadge: string;
  timeLabel: string;
  location: string;
  host: string;
  description: string;
  attending: number;
  capacity: number;
  accentGradient: string;
  badgeColor: string;
  attendees: { initials: string; color: string }[];
  icon: "film" | "laptop" | "users" | "mic" | "coffee";
}

const INITIAL_EVENTS: CampusEventItem[] = [
  {
    id: "evt-movie-night",
    title: "Dorm Movie Night",
    category: "Movie",
    filterBucket: "Today",
    dateBadge: "Tonight",
    timeLabel: "9:30 PM",
    location: "North Quad Amphitheater",
    host: "Film & Media Club",
    description:
      "Outdoor projector screening of Everything Everywhere All at Once with warm kettle corn and cozy blankets.",
    attending: 96,
    capacity: 140,
    accentGradient: "from-indigo-600/35 via-violet-600/25 to-slate-900/80",
    badgeColor: "border-indigo-400/30 bg-indigo-500/15 text-indigo-200",
    attendees: [
      { initials: "MK", color: "bg-indigo-500/35 text-indigo-100" },
      { initials: "SR", color: "bg-violet-500/35 text-violet-100" },
      { initials: "AL", color: "bg-emerald-500/35 text-emerald-100" },
      { initials: "DJ", color: "bg-sky-500/35 text-sky-100" },
    ],
    icon: "film",
  },
  {
    id: "evt-cs-study-jam",
    title: "CS Study Jam",
    category: "Study",
    filterBucket: "Today",
    dateBadge: "Today",
    timeLabel: "6:00 PM",
    location: "Engineering Hall 204 & Audio Room",
    host: "ACM Peer Mentors",
    description:
      "Graph algorithms whiteboard sprint, midterm prep sheets, and pair-debugging help before Friday's problem set.",
    attending: 64,
    capacity: 80,
    accentGradient: "from-emerald-600/30 via-teal-600/20 to-slate-900/80",
    badgeColor: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200",
    attendees: [
      { initials: "AR", color: "bg-emerald-500/35 text-emerald-100" },
      { initials: "KN", color: "bg-indigo-500/35 text-indigo-100" },
      { initials: "ZP", color: "bg-cyan-500/35 text-cyan-100" },
      { initials: "TW", color: "bg-violet-500/35 text-violet-100" },
    ],
    icon: "laptop",
  },
  {
    id: "evt-welcome-mixer",
    title: "Campus Welcome Mixer",
    category: "Social",
    filterBucket: "This Week",
    dateBadge: "Thu, Oct 24",
    timeLabel: "7:00 PM",
    location: "Student Union Rooftop",
    host: "DormRoom Ambassadors",
    description:
      "Speed-friending circles across majors, iced matcha bar, and live campus club booths to meet new faces.",
    attending: 142,
    capacity: 200,
    accentGradient: "from-purple-600/35 via-fuchsia-600/20 to-slate-900/80",
    badgeColor: "border-purple-400/30 bg-purple-500/15 text-purple-200",
    attendees: [
      { initials: "EP", color: "bg-purple-500/35 text-purple-100" },
      { initials: "RG", color: "bg-pink-500/35 text-pink-100" },
      { initials: "BH", color: "bg-indigo-500/35 text-indigo-100" },
      { initials: "NK", color: "bg-emerald-500/35 text-emerald-100" },
    ],
    icon: "users",
  },
  {
    id: "evt-open-mic",
    title: "Dorm Room Open Mic",
    category: "Music",
    filterBucket: "This Week",
    dateBadge: "Fri, Oct 25",
    timeLabel: "8:30 PM",
    location: "West Hall Basement Cafe",
    host: "Indie Acoustics Collective",
    description:
      "Unplugged guitar sets, poetry slams, synth loops, and warm pour-over coffee in a candlelit lounge.",
    attending: 78,
    capacity: 110,
    accentGradient: "from-amber-500/25 via-rose-500/20 to-slate-900/80",
    badgeColor: "border-amber-400/30 bg-amber-500/15 text-amber-200",
    attendees: [
      { initials: "JL", color: "bg-amber-500/35 text-amber-100" },
      { initials: "VC", color: "bg-rose-500/35 text-rose-100" },
      { initials: "OM", color: "bg-violet-500/35 text-violet-100" },
      { initials: "PR", color: "bg-indigo-500/35 text-indigo-100" },
    ],
    icon: "mic",
  },
];

const CALENDAR_SLOTS = [
  {
    day: "Today",
    date: "Tue",
    items: [
      { time: "6:00 PM", title: "CS Study Jam", spot: "Eng Hall 204", tone: "emerald" },
      { time: "8:00 PM", title: "West Hall Trivia", spot: "West Hall Commons", tone: "violet" },
      { time: "9:30 PM", title: "Dorm Movie Night", spot: "North Quad", tone: "indigo" },
    ],
  },
  {
    day: "Tomorrow",
    date: "Wed",
    items: [
      { time: "5:30 PM", title: "Sunset Run Club", spot: "Track Pavilion", tone: "emerald" },
      { time: "8:00 PM", title: "Founder Fireside Chat", spot: "Innovation Loft", tone: "indigo" },
    ],
  },
  {
    day: "Thursday",
    date: "Thu",
    items: [
      { time: "7:00 PM", title: "Campus Welcome Mixer", spot: "Union Rooftop", tone: "violet" },
    ],
  },
  {
    day: "Friday",
    date: "Fri",
    items: [
      { time: "8:30 PM", title: "Dorm Room Open Mic", spot: "West Hall Cafe", tone: "amber" },
    ],
  },
];

interface EventsHubProps {
  profile: Profile;
  initialOnlineCount: number;
  pendingFriendCount: number;
}

export function EventsHub({
  profile,
  initialOnlineCount,
  pendingFriendCount,
}: EventsHubProps) {
  const [activeFilter, setActiveFilter] = useState<EventFilter>("Today");
  const [rsvpIds, setRsvpIds] = useState<Record<string, boolean>>({
    "evt-cs-study-jam": true,
  });
  const [heroJoined, setHeroJoined] = useState(false);
  const [countdownSec, setCountdownSec] = useState(2 * 3600 + 14 * 60 + 38);
  const [toastNotice, setToastNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toastNotice) return;
    const t = window.setTimeout(() => setToastNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastNotice]);

  const formattedCountdown = useMemo(() => {
    const h = Math.floor(countdownSec / 3600);
    const m = Math.floor((countdownSec % 3600) / 60);
    const s = countdownSec % 60;
    return `${String(h).padStart(2, "0")}h : ${String(m).padStart(2, "0")}m : ${String(s).padStart(2, "0")}s`;
  }, [countdownSec]);

  const filteredEvents = useMemo(() => {
    if (activeFilter === "Today") {
      return INITIAL_EVENTS.filter((e) => e.filterBucket === "Today");
    }
    if (activeFilter === "This Week") {
      return INITIAL_EVENTS;
    }
    if (activeFilter === "My RSVPs") {
      return INITIAL_EVENTS.filter((e) => Boolean(rsvpIds[e.id]));
    }
    return INITIAL_EVENTS;
  }, [activeFilter, rsvpIds]);

  const toggleRsvp = (evt: CampusEventItem) => {
    setRsvpIds((prev) => {
      const nextValue = !prev[evt.id];
      setToastNotice(
        nextValue
          ? `RSVP confirmed for ${evt.title} (${evt.timeLabel}).`
          : `Removed RSVP for ${evt.title}.`,
      );
      return { ...prev, [evt.id]: nextValue };
    });
  };

  const renderEventIcon = (icon: CampusEventItem["icon"]) => {
    switch (icon) {
      case "film":
        return <Film className="h-6 w-6 text-indigo-200" />;
      case "laptop":
        return <Laptop className="h-6 w-6 text-emerald-200" />;
      case "users":
        return <Users className="h-6 w-6 text-purple-200" />;
      case "mic":
        return <Mic2 className="h-6 w-6 text-amber-200" />;
      default:
        return <Coffee className="h-6 w-6 text-indigo-200" />;
    }
  };

  const rsvpTotal =
    Object.values(rsvpIds).filter(Boolean).length + (heroJoined ? 1 : 0);

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col text-slate-100">
      <DormRoomHeader
        profile={profile}
        onlineCount={initialOnlineCount}
        isSocketConnected
        pendingFriendCount={pendingFriendCount}
      />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        {toastNotice && (
          <div className="glass-panel flex items-center justify-between rounded-2xl border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-glow-emerald">
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              {toastNotice}
            </span>
            <button
              type="button"
              onClick={() => setToastNotice(null)}
              className="text-emerald-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Top Page Title + Hero Featured Event */}
        <section className="glass-panel-strong relative overflow-hidden rounded-[2rem] border border-white/10 p-6 sm:p-8 shadow-card">
          {/* Ambient Blurred Backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-violet-600/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-10 h-72 w-72 rounded-full bg-indigo-600/20 blur-3xl"
          />

          <div className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-violet-200 shadow-glow-violet">
                  <Flame className="h-3.5 w-3.5 text-violet-300" />
                  Featured Campus Event
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  {184 + (heroJoined ? 1 : 0)} attending
                </span>
              </div>

              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-4xl">
                  Tonight: West Hall Trivia at 8:00 PM
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
                  Team up in tables of 4 across DormRoom voice squads for pop
                  culture, campus lore, and rapid-fire CS trivia. Top 3 squads
                  unlock the Trivia Champion profile badge.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="inline-flex items-center gap-2 rounded-2xl border border-white/10 bg-black/35 px-4 py-2.5 backdrop-blur-md">
                  <Clock className="h-4 w-4 text-indigo-400" />
                  <span className="text-xs text-slate-400">Starts in</span>
                  <span className="font-mono text-sm font-bold text-white">
                    {formattedCountdown}
                  </span>
                </div>

                <div className="inline-flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs text-slate-300">
                  <MapPin className="h-4 w-4 text-violet-400" />
                  West Hall Commons & Live Room
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setHeroJoined((prev) => {
                      const next = !prev;
                      setToastNotice(
                        next
                          ? "Spot locked for Tonight: West Hall Trivia at 8:00 PM!"
                          : "Left the West Hall Trivia roster.",
                      );
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-bold transition-all duration-200 ${
                    heroJoined
                      ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200 shadow-glow-emerald"
                      : "uiverse-glow-btn text-white"
                  }`}
                >
                  {heroJoined ? (
                    <>
                      <Check className="h-4 w-4" />
                      Joined Trivia Roster
                    </>
                  ) : (
                    <>
                      <Trophy className="h-4 w-4" />
                      Join Trivia
                    </>
                  )}
                </button>

                <span className="text-xs text-slate-400">
                  {rsvpTotal} upcoming event{rsvpTotal === 1 ? "" : "s"} in your
                  RSVPs
                </span>
              </div>
            </div>

            {/* Right Hero Photo / Atmospheric Preview */}
            <div className="lg:col-span-5">
              <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-indigo-900/60 via-[#1b1640] to-violet-900/50 p-5 shadow-glow">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/40 px-3 py-1 font-semibold text-white backdrop-blur-md">
                    <Trophy className="h-3.5 w-3.5 text-amber-300" />
                    Grand Prize: 3x Pizza & Badge
                  </span>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    Open Lobby
                  </span>
                </div>

                <div className="my-6 grid grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center backdrop-blur-md">
                    <p className="text-lg font-bold text-white">6</p>
                    <p className="text-[11px] text-slate-400">Rounds</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center backdrop-blur-md">
                    <p className="text-lg font-bold text-violet-300">42</p>
                    <p className="text-[11px] text-slate-400">Squads</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center backdrop-blur-md">
                    <p className="text-lg font-bold text-emerald-300">
                      {184 + (heroJoined ? 1 : 0)}
                    </p>
                    <p className="text-[11px] text-slate-400">Attending</p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/35 px-4 py-3">
                  <div className="flex -space-x-2">
                    {["AR", "MY", "LK", "ZT", "JP"].map((tag, idx) => (
                      <div
                        key={tag}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#16142C] text-[10px] font-bold text-white ${
                          [
                            "bg-indigo-500",
                            "bg-violet-500",
                            "bg-emerald-500",
                            "bg-sky-500",
                            "bg-rose-500",
                          ][idx]
                        }`}
                      >
                        {tag}
                      </div>
                    ))}
                  </div>
                  <span className="text-xs font-medium text-slate-300">
                    +179 students from {profile.university_name}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Filters Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div className="glass-panel inline-flex flex-wrap items-center gap-1.5 rounded-2xl p-1.5">
            {(["Today", "This Week", "My RSVPs", "Calendar"] as EventFilter[]).map(
              (tab) => {
                const isActive = activeFilter === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveFilter(tab)}
                    className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                      isActive
                        ? "bg-gradient-to-r from-indigo-500 to-violet-600 text-white shadow-glow"
                        : "text-slate-300 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {tab === "Calendar" && <CalendarDays className="h-3.5 w-3.5" />}
                    {tab}
                    {tab === "My RSVPs" && (
                      <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px]">
                        {Object.values(rsvpIds).filter(Boolean).length}
                      </span>
                    )}
                  </button>
                );
              },
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Calendar className="h-4 w-4 text-indigo-400" />
            <span>Showing campus happenings for</span>
            <span className="font-semibold text-white">
              {profile.university_name}
            </span>
          </div>
        </section>

        {/* Calendar Schedule View OR Event Cards Grid */}
        {activeFilter === "Calendar" ? (
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {CALENDAR_SLOTS.map((slot) => (
              <div
                key={slot.day}
                className="glass-panel uiverse-card-hover flex flex-col gap-3 rounded-3xl p-5"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <p className="text-sm font-bold text-white">{slot.day}</p>
                    <p className="text-xs text-slate-400">Campus Schedule</p>
                  </div>
                  <span className="rounded-xl border border-indigo-400/25 bg-indigo-500/15 px-2.5 py-1 text-xs font-bold text-indigo-200">
                    {slot.date}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {slot.items.map((item) => (
                    <div
                      key={item.title}
                      className="rounded-2xl border border-white/10 bg-white/[0.03] p-3"
                    >
                      <p className="text-[11px] font-bold text-indigo-300">
                        {item.time}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-white">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">{item.spot}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ) : filteredEvents.length === 0 ? (
          <section className="glass-panel flex flex-col items-center justify-center rounded-3xl p-12 text-center">
            <Calendar className="h-10 w-10 text-indigo-400/70" />
            <h2 className="mt-3 text-lg font-bold text-white">
              No RSVPs in this view yet
            </h2>
            <p className="mt-1 max-w-sm text-xs text-slate-400">
              Switch to Today or This Week to RSVP for upcoming dorm movie nights,
              study jams, and open mic sessions.
            </p>
            <button
              type="button"
              onClick={() => setActiveFilter("This Week")}
              className="uiverse-glow-btn mt-4 rounded-xl px-5 py-2 text-xs font-bold text-white"
            >
              Browse This Week
            </button>
          </section>
        ) : (
          <section className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
            {filteredEvents.map((evt) => {
              const isRsvped = Boolean(rsvpIds[evt.id]);
              const count = evt.attending + (isRsvped ? 1 : 0);

              return (
                <article
                  key={evt.id}
                  className="glass-panel uiverse-card-hover flex flex-col justify-between overflow-hidden rounded-3xl"
                >
                  <div>
                    {/* Cover Thumbnail */}
                    <div
                      className={`relative flex h-36 flex-col justify-between bg-gradient-to-br ${evt.accentGradient} p-4`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${evt.badgeColor}`}
                        >
                          {evt.dateBadge} • {evt.timeLabel}
                        </span>
                        <span className="rounded-full bg-black/35 px-2.5 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-md">
                          {evt.category}
                        </span>
                      </div>

                      <div className="flex items-end justify-between">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-black/35 backdrop-blur-md">
                          {renderEventIcon(evt.icon)}
                        </div>
                        <span className="text-[11px] font-medium text-slate-200">
                          {count}/{evt.capacity} spots
                        </span>
                      </div>
                    </div>

                    {/* Body */}
                    <div className="space-y-2.5 p-5">
                      <div>
                        <h3 className="text-base font-bold text-white">
                          {evt.title}
                        </h3>
                        <p className="mt-0.5 text-[11px] font-medium text-indigo-300">
                          {evt.host}
                        </p>
                      </div>

                      <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                        {evt.description}
                      </p>

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                        <span className="truncate">{evt.location}</span>
                      </div>
                    </div>
                  </div>

                  {/* Footer with participant faces & Uiverse RSVP */}
                  <div className="flex items-center justify-between border-t border-white/10 px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <div className="flex -space-x-2">
                        {evt.attendees.map((att) => (
                          <div
                            key={att.initials}
                            className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#16142C] text-[10px] font-bold ${att.color}`}
                          >
                            {att.initials}
                          </div>
                        ))}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        +{count - 4}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleRsvp(evt)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                        isRsvped
                          ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200 shadow-glow-emerald"
                          : "uiverse-glow-btn text-white"
                      }`}
                    >
                      {isRsvped ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          RSVP&apos;d
                        </>
                      ) : (
                        "RSVP"
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
