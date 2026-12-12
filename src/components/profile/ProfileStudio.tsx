"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  BadgeCheck,
  Building2,
  Check,
  Compass,
  Edit3,
  Globe,
  Hash,
  HeartHandshake,
  Link2,
  Loader2,
  MapPin,
  Save,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { DormRoomHeader } from "@/components/layout/DormRoomHeader";
import {
  BRAND_CONFIG,
  INTEREST_SUGGESTIONS,
  VIBE_INTENTS,
} from "@/config/brand";
import { createClient } from "@/lib/supabase/client";
import type {
  FriendshipRecord,
  Profile,
  VibeIntent,
} from "@/types/database";

const PROFILE_EXTRAS_STORAGE_KEY = "dormroom_profile_extras_v1";

const INTEREST_OPTIONS = Array.from(
  new Set([
    "Coding",
    "Indie Music",
    "Coffee",
    "Trivia",
    "Gaming",
    ...INTEREST_SUGGESTIONS,
  ]),
);

const ACHIEVEMENTS = [
  {
    id: "early-adopter",
    title: "Early Adopter",
    subtitle: "Joined DormRoom launch cohort",
    accent: "from-amber-500/30 to-orange-500/20 border-amber-400/35 text-amber-200",
    icon: Sparkles,
  },
  {
    id: "trivia-champion",
    title: "Trivia Champion",
    subtitle: "West Hall Trivia top table finisher",
    accent: "from-violet-500/30 to-indigo-500/20 border-violet-400/35 text-violet-200",
    icon: Trophy,
  },
  {
    id: "first-match",
    title: "First Match",
    subtitle: "Completed first 60s Blind-Vibe call",
    accent: "from-emerald-500/30 to-teal-500/20 border-emerald-400/35 text-emerald-200",
    icon: HeartHandshake,
  },
];

interface ProfileExtras {
  bio: string;
  dormLocation: string;
  targetYear: string;
  dormPreference: string;
  openTopics: string;
  yearLabel: string;
  connectedGithub: boolean;
  connectedSpotify: boolean;
}

interface ProfileStudioProps {
  initialProfile: Profile;
  friendships: FriendshipRecord[];
  initialOnlineCount: number;
}

export function ProfileStudio({
  initialProfile,
  friendships,
  initialOnlineCount,
}: ProfileStudioProps) {
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [fullName, setFullName] = useState(initialProfile.full_name);
  const [major, setMajor] = useState(
    initialProfile.major_or_stream || "Computer Science",
  );
  const [city, setCity] = useState(initialProfile.city || "");
  const [country, setCountry] = useState(initialProfile.country || "");
  const [vibeIntent, setVibeIntent] = useState<VibeIntent>(
    initialProfile.vibe_intent,
  );
  const [interests, setInterests] = useState<string[]>(
    initialProfile.interests.length > 0
      ? initialProfile.interests.slice(0, BRAND_CONFIG.maxInterestTags)
      : ["Coding", "Indie Music", "Coffee", "Trivia", "Gaming"],
  );

  const [extras, setExtras] = useState<ProfileExtras>({
    bio: "Computer Science sophomore • West Hall • Guitar player & coffee lover",
    dormLocation: "West Hall, Room 304",
    targetYear: "Year 1 – Year 3",
    dormPreference: "Same Campus & West Hall",
    openTopics: "Hackathons, Indie playlists, Late-night coffee runs",
    yearLabel: "Year 2",
    connectedGithub: true,
    connectedSpotify: true,
  });

  const [isEditingBanner, setIsEditingBanner] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(
        `${PROFILE_EXTRAS_STORAGE_KEY}_${initialProfile.id}`,
      );
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ProfileExtras>;
        setExtras((prev) => ({ ...prev, ...parsed }));
      }
    } catch {
      // Ignore storage errors
    }
  }, [initialProfile.id]);

  const acceptedFriends = useMemo(
    () => friendships.filter((f) => f.status === "ACCEPTED"),
    [friendships],
  );

  const pendingCount = useMemo(
    () =>
      friendships.filter(
        (f) => f.status === "PENDING" && f.addressee_id === profile.id,
      ).length,
    [friendships, profile.id],
  );

  const toggleInterest = (tag: string) => {
    setInterests((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((t) => t !== tag);
      }
      if (prev.length >= BRAND_CONFIG.maxInterestTags) {
        setSaveError(
          `You can select up to ${BRAND_CONFIG.maxInterestTags} interest tags.`,
        );
        return prev;
      }
      setSaveError(null);
      return [...prev, tag];
    });
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveMessage(null);

    try {
      window.localStorage.setItem(
        `${PROFILE_EXTRAS_STORAGE_KEY}_${profile.id}`,
        JSON.stringify(extras),
      );
    } catch {
      // Ignore storage errors
    }

    try {
      const supabase = createClient();
      // Only update user-editable columns (never role/is_banned/suspended_until/is_verified)
      const { data, error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim() || profile.full_name,
          major_or_stream: major.trim() || profile.major_or_stream,
          city: city.trim() || profile.city,
          country: country.trim() || profile.country,
          interests,
          vibe_intent: vibeIntent,
        })
        .eq("id", profile.id)
        .select("*")
        .single();

      if (error) {
        setSaveError(error.message);
      } else if (data) {
        setProfile(data as Profile);
        setSaveMessage("Profile and match preferences saved.");
        setIsEditingBanner(false);
      }
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Could not save profile changes.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const initials = useMemo(() => {
    const parts = (fullName || profile.full_name || "DR")
      .trim()
      .split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }, [fullName, profile.full_name]);

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col text-slate-100">
      <DormRoomHeader
        profile={profile}
        onlineCount={initialOnlineCount}
        isSocketConnected
        pendingFriendCount={pendingCount}
      />

      <main className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        {(saveMessage || saveError) && (
          <div
            className={`glass-panel flex items-center justify-between rounded-2xl px-4 py-2.5 text-xs font-medium ${
              saveError
                ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
                : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
            }`}
          >
            <span>{saveError || saveMessage}</span>
            <button
              type="button"
              onClick={() => {
                setSaveMessage(null);
                setSaveError(null);
              }}
              className="opacity-75 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Header Profile Banner Card */}
        <section className="glass-panel-strong relative overflow-hidden rounded-[2rem] p-6 sm:p-8 shadow-card">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-indigo-600/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-violet-600/20 blur-3xl"
          />

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              {/* Avatar Ring */}
              <div className="relative shrink-0">
                <div className="flex h-24 w-24 items-center justify-center rounded-3xl border-2 border-indigo-400/50 bg-gradient-to-br from-indigo-500 via-violet-600 to-purple-700 text-2xl font-bold text-white shadow-glow">
                  {initials}
                </div>
                <span className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#16142C] bg-emerald-500 text-white shadow-glow-emerald">
                  <BadgeCheck className="h-4 w-4" />
                </span>
              </div>

              {/* Identity + Badges */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    {fullName} — {major}, {extras.yearLabel}
                  </h1>
                  {profile.is_verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 shadow-glow-emerald">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verified • {profile.university_name}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-200">
                      <Globe className="h-3.5 w-3.5" />
                      Open Lounge
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    Online
                  </span>
                </div>

                <p className="max-w-2xl text-sm text-slate-300">{extras.bio}</p>

                <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 font-medium text-indigo-200">
                    <Building2 className="h-3.5 w-3.5 text-indigo-400" />
                    {extras.dormLocation}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-slate-300">
                    <MapPin className="h-3.5 w-3.5 text-violet-400" />
                    {city || "Campus"}
                    {country ? `, ${country}` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-slate-300">
                    @{profile.username}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsEditingBanner((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-400/40 hover:bg-white/10"
              >
                <Edit3 className="h-3.5 w-3.5 text-indigo-300" />
                {isEditingBanner ? "Close Editor" : "Edit Bio & Dorm"}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveProfile}
                className="uiverse-glow-btn inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Changes
              </button>
            </div>
          </div>

          {/* Expandable Banner Editor */}
          {isEditingBanner && (
            <div className="relative z-10 mt-6 grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-black/30 p-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Display Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Major / Stream
                </label>
                <input
                  type="text"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Year Label
                </label>
                <input
                  type="text"
                  value={extras.yearLabel}
                  onChange={(e) =>
                    setExtras((p) => ({ ...p, yearLabel: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Dorm Info Badge
                </label>
                <input
                  type="text"
                  value={extras.dormLocation}
                  onChange={(e) =>
                    setExtras((p) => ({ ...p, dormLocation: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  City
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Country
                </label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Bio
                </label>
                <input
                  type="text"
                  value={extras.bio}
                  onChange={(e) =>
                    setExtras((p) => ({ ...p, bio: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
            </div>
          )}
        </section>

        {/* Main 2-Column Content Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Interest Tags + Match Preferences */}
          <div className="space-y-6 lg:col-span-7">
            {/* Interest Tags */}
            <section className="glass-panel rounded-3xl p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-white">
                    <Hash className="h-4 w-4 text-indigo-400" />
                    Interest Tags
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Click to customize up to {BRAND_CONFIG.maxInterestTags} glowing
                    tags used to spark better Blind-Vibe icebreakers.
                  </p>
                </div>
                <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-200">
                  {interests.length}/{BRAND_CONFIG.maxInterestTags}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {INTEREST_OPTIONS.map((tag) => {
                  const selected = interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleInterest(tag)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        selected
                          ? "border border-indigo-400/50 bg-gradient-to-r from-indigo-500/30 to-violet-500/30 text-white shadow-glow"
                          : "border border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:bg-white/10"
                      }`}
                    >
                      {selected && <Check className="h-3 w-3 text-emerald-300" />}
                      {tag}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Match Preferences */}
            <section className="glass-panel rounded-3xl p-6">
              <div className="mb-4">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <Compass className="h-4 w-4 text-violet-400" />
                  Match Preferences
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Tune who you pair with in 1-on-1 audio matches and topic prompts.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Target Year
                  </label>
                  <select
                    value={extras.targetYear}
                    onChange={(e) =>
                      setExtras((p) => ({ ...p, targetYear: e.target.value }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#141229] px-3 py-2.5 text-xs text-white focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="Any Year">Any Year</option>
                    <option value="Year 1 – Year 2">Year 1 – Year 2</option>
                    <option value="Year 1 – Year 3">Year 1 – Year 3</option>
                    <option value="Senior & Grad">Senior &amp; Grad</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Dorm Location Preference
                  </label>
                  <select
                    value={extras.dormPreference}
                    onChange={(e) =>
                      setExtras((p) => ({
                        ...p,
                        dormPreference: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#141229] px-3 py-2.5 text-xs text-white focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="Same Campus & West Hall">
                      Same Campus &amp; West Hall
                    </option>
                    <option value="My Campus Only">My Campus Only</option>
                    <option value="Cross-College (City)">
                      Cross-College (City)
                    </option>
                    <option value="Cross-College (Global)">
                      Cross-College (Global)
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Open Topics
                  </label>
                  <input
                    type="text"
                    value={extras.openTopics}
                    onChange={(e) =>
                      setExtras((p) => ({ ...p, openTopics: e.target.value }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-2 block text-xs font-semibold text-slate-300">
                    Vibe Intent
                  </label>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {VIBE_INTENTS.map((item) => {
                      const active = vibeIntent === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => setVibeIntent(item.value)}
                          className={`rounded-2xl border p-3 text-left transition-all ${
                            active
                              ? "border-violet-400/50 bg-violet-500/15 shadow-glow-violet"
                              : "border-white/10 bg-white/[0.03] hover:bg-white/5"
                          }`}
                        >
                          <p className="text-xs font-bold text-white">
                            {item.label}
                          </p>
                          <p className="mt-1 text-[11px] leading-snug text-slate-400">
                            {item.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Friends List, Achievement Shelf, Connected Accounts */}
          <div className="space-y-6 lg:col-span-5">
            {/* Friends List */}
            <section className="glass-panel rounded-3xl p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <Users className="h-4 w-4 text-emerald-400" />
                  Friends List
                </h2>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  {acceptedFriends.length} Connected
                </span>
              </div>

              {acceptedFriends.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-5 text-center">
                  <p className="text-xs font-medium text-slate-300">
                    No accepted friends yet
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Hop into the Lobby or Campus Lounges to unlock your first Friend
                    Vault.
                  </p>
                  <Link
                    href="/lobby"
                    className="uiverse-glow-btn mt-3 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white"
                  >
                    Go to Lobby
                  </Link>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {acceptedFriends.map((friend) => (
                    <div
                      key={friend.id}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/35 to-violet-500/35 text-xs font-bold text-white">
                          {friend.peer.full_name.slice(0, 2).toUpperCase()}
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-[#16142C] ${
                              friend.peer.is_online
                                ? "bg-emerald-400"
                                : "bg-slate-500"
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white">
                            {friend.peer.full_name}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            {friend.peer.university_name} •{" "}
                            {friend.peer.is_online ? "Active now" : "Offline"}
                          </p>
                        </div>
                      </div>
                      <Link
                        href="/lobby"
                        className="shrink-0 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-1.5 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                      >
                        Vault
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Achievement / Badge Shelf */}
            <section className="glass-panel rounded-3xl p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <Award className="h-4 w-4 text-amber-300" />
                  Achievement Shelf
                </h2>
                <span className="text-[11px] text-slate-400">3 Unlocked</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
                {ACHIEVEMENTS.map((badge) => {
                  const Icon = badge.icon;
                  return (
                    <div
                      key={badge.id}
                      className={`uiverse-card-hover flex items-center gap-3 rounded-2xl border bg-gradient-to-r p-3.5 ${badge.accent}`}
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/30 backdrop-blur-md">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white">
                          {badge.title}
                        </p>
                        <p className="text-[11px] text-slate-300/90">
                          {badge.subtitle}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Connected Accounts Bar */}
            <section className="glass-panel rounded-3xl p-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <Link2 className="h-4 w-4 text-indigo-400" />
                  Connected Accounts
                </h2>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-white">
                      {profile.is_verified ? "Campus Email" : "Google / Email Auth"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {profile.email}
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    Connected
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-white">GitHub</p>
                    <p className="text-[11px] text-slate-400">
                      Show project repos in Study Lounges
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setExtras((p) => ({
                        ...p,
                        connectedGithub: !p.connectedGithub,
                      }))
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      extras.connectedGithub
                        ? "bg-indigo-500/20 text-indigo-200 border border-indigo-400/35"
                        : "bg-white/5 text-slate-300 border border-white/10"
                    }`}
                  >
                    {extras.connectedGithub ? "Linked" : "Connect"}
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-white">Spotify</p>
                    <p className="text-[11px] text-slate-400">
                      Share listening vibe in Jam Lounges
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setExtras((p) => ({
                        ...p,
                        connectedSpotify: !p.connectedSpotify,
                      }))
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      extras.connectedSpotify
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"
                        : "bg-white/5 text-slate-300 border border-white/10"
                    }`}
                  >
                    {extras.connectedSpotify ? "Linked" : "Connect"}
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
