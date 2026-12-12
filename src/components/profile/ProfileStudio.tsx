"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  Building2,
  Check,
  Compass,
  Globe,
  Hash,
  HeartHandshake,
  Link2,
  Loader2,
  Mail,
  MapPin,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Users,
  X,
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

interface ProfileStudioProps {
  initialProfile: Profile;
  authEmail: string | null;
  friendships: FriendshipRecord[];
  initialOnlineCount: number;
}

interface EditableFormState {
  full_name: string;
  username: string;
  major: string;
  academic_year: string;
  bio: string;
  campus_or_dorm: string;
  city: string;
  interests: string[];
  target_year: string;
  dorm_preference: string;
  open_topics: string;
  vibe_intent: VibeIntent | null;
  github_handle: string;
  spotify_handle: string;
}

function buildInitialFormState(profile: Profile): EditableFormState {
  return {
    full_name: profile.full_name ?? "",
    username: profile.username ?? "",
    major: profile.major ?? profile.major_or_stream ?? "",
    academic_year: profile.academic_year ?? "",
    bio: profile.bio ?? "",
    campus_or_dorm: profile.campus_or_dorm ?? "",
    city: profile.city ?? "",
    interests: Array.isArray(profile.interests)
      ? profile.interests.slice(0, BRAND_CONFIG.maxInterestTags)
      : [],
    target_year: profile.target_year ?? "",
    dorm_preference: profile.dorm_preference ?? "",
    open_topics: profile.open_topics ?? "",
    vibe_intent: profile.vibe_intent ?? null,
    github_handle: profile.github_handle ?? "",
    spotify_handle: profile.spotify_handle ?? "",
  };
}

export function ProfileStudio({
  initialProfile,
  authEmail,
  friendships,
  initialOnlineCount,
}: ProfileStudioProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [resolvedEmail, setResolvedEmail] = useState<string | null>(
    authEmail ?? initialProfile.email ?? null
  );
  const [form, setForm] = useState<EditableFormState>(() =>
    buildInitialFormState(initialProfile)
  );
  const [customTagInput, setCustomTagInput] = useState("");
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const hasMountedRef = useRef(false);
  const skipNextAutoSaveRef = useRef(true);
  const latestFormRef = useRef(form);
  latestFormRef.current = form;

  // Verify live auth.users session & sync latest row from Supabase on mount
  useEffect(() => {
    let active = true;
    async function syncAuthenticatedProfile() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!active || !user) return;

      const normalizedEmail = user.email ? user.email.toLowerCase() : null;
      setResolvedEmail(normalizedEmail);

      const { data: freshProfile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (!active || !freshProfile) return;

      const typed = freshProfile as Profile;
      skipNextAutoSaveRef.current = true;
      setProfile(typed);
      setForm(buildInitialFormState(typed));
    }

    void syncAuthenticatedProfile();
    return () => {
      active = false;
    };
  }, [supabase]);

  const persistProfile = useCallback(
    async (
      nextForm: EditableFormState,
      options?: { refreshRouter?: boolean }
    ) => {
      setSaveStatus("saving");
      setSaveError(null);

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          setSaveStatus("error");
          setSaveError("Session expired. Please sign in again.");
          return;
        }

        const emailToPersist = user.email
          ? user.email.toLowerCase()
          : resolvedEmail;
        const cleanedUsername = nextForm.username
          .trim()
          .replace(/^@+/, "")
          .toLowerCase();
        const cleanedMajor = nextForm.major.trim() || null;

        // Only update user-editable columns (never role/is_banned/suspended_until/is_verified)
        const payload = {
          email: emailToPersist,
          full_name: nextForm.full_name.trim() || profile.full_name || "User",
          username: cleanedUsername || profile.username,
          major: cleanedMajor,
          major_or_stream: cleanedMajor,
          academic_year: nextForm.academic_year.trim() || null,
          bio: nextForm.bio.trim() || null,
          campus_or_dorm: nextForm.campus_or_dorm.trim() || null,
          city: nextForm.city.trim(),
          interests: nextForm.interests.slice(0, BRAND_CONFIG.maxInterestTags),
          target_year: nextForm.target_year.trim() || null,
          dorm_preference: nextForm.dorm_preference.trim() || null,
          open_topics: nextForm.open_topics.trim() || null,
          vibe_intent: nextForm.vibe_intent,
          github_handle: nextForm.github_handle.trim() || null,
          spotify_handle: nextForm.spotify_handle.trim() || null,
        };

        const { data, error } = await supabase
          .from("profiles")
          .update(payload)
          .eq("id", user.id)
          .select("*")
          .single();

        if (error) {
          setSaveStatus("error");
          setSaveError(
            error.code === "23505"
              ? "That username is already taken."
              : error.message
          );
          return;
        }

        if (data) {
          setProfile(data as Profile);
          setSaveStatus("saved");
          if (options?.refreshRouter) {
            router.refresh();
          }
        }
      } catch (err) {
        setSaveStatus("error");
        setSaveError(
          err instanceof Error ? err.message : "Could not save profile changes."
        );
      }
    },
    [profile.full_name, profile.username, resolvedEmail, router, supabase]
  );

  // 500ms debounced auto-save whenever any editable field changes
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    setSaveStatus("saving");
    const timer = window.setTimeout(() => {
      void persistProfile(latestFormRef.current);
    }, 500);

    return () => window.clearTimeout(timer);
  }, [form, persistProfile]);

  const acceptedFriends = useMemo(
    () => friendships.filter((f) => f.status === "ACCEPTED"),
    [friendships]
  );

  // Real DB-derived milestones only (no fake static achievements)
  const unlockedMilestones = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      subtitle: string;
      accent: string;
      icon: typeof Sparkles;
    }> = [];

    if (
      form.full_name.trim() &&
      form.username.trim() &&
      (form.bio.trim() || form.major.trim())
    ) {
      items.push({
        id: "profile-ready",
        title: "Profile Ready",
        subtitle: "Added name, handle, and campus bio",
        accent:
          "from-indigo-500/25 to-violet-500/20 border-indigo-400/35 text-indigo-200",
        icon: Sparkles,
      });
    }

    if (profile.is_verified && profile.account_type !== "OPEN_GUEST") {
      items.push({
        id: "verified-campus",
        title: "Verified Campus",
        subtitle: profile.university_name || "Verified student email",
        accent:
          "from-emerald-500/25 to-teal-500/20 border-emerald-400/35 text-emerald-200",
        icon: ShieldCheck,
      });
    }

    if (acceptedFriends.length > 0) {
      items.push({
        id: "first-connection",
        title:
          acceptedFriends.length === 1
            ? "First Friend"
            : `${acceptedFriends.length} Friends Connected`,
        subtitle: "Unlocked Friend Vault messaging",
        accent:
          "from-violet-500/25 to-fuchsia-500/20 border-violet-400/35 text-violet-200",
        icon: HeartHandshake,
      });
    }

    return items;
  }, [
    acceptedFriends.length,
    form.bio,
    form.full_name,
    form.major,
    form.username,
    profile.account_type,
    profile.is_verified,
    profile.university_name,
  ]);

  const allSelectableTags = useMemo(() => {
    return Array.from(new Set([...form.interests, ...INTEREST_SUGGESTIONS]));
  }, [form.interests]);

  const toggleInterest = (tag: string) => {
    setSaveError(null);
    setForm((prev) => {
      if (prev.interests.includes(tag)) {
        return {
          ...prev,
          interests: prev.interests.filter((t) => t !== tag),
        };
      }
      if (prev.interests.length >= BRAND_CONFIG.maxInterestTags) {
        setSaveError(
          `You can select up to ${BRAND_CONFIG.maxInterestTags} interest tags.`
        );
        return prev;
      }
      return {
        ...prev,
        interests: [...prev.interests, tag],
      };
    });
  };

  const handleAddCustomInterest = () => {
    const cleaned = customTagInput.trim();
    if (!cleaned) return;
    setSaveError(null);

    if (form.interests.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      setCustomTagInput("");
      return;
    }

    if (form.interests.length >= BRAND_CONFIG.maxInterestTags) {
      setSaveError(
        `You can select up to ${BRAND_CONFIG.maxInterestTags} interest tags.`
      );
      return;
    }

    setForm((prev) => ({
      ...prev,
      interests: [...prev.interests, cleaned],
    }));
    setCustomTagInput("");
  };

  const initials = useMemo(() => {
    const parts = (form.full_name || resolvedEmail || "DR")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return (parts[0] ?? "DR").slice(0, 2).toUpperCase();
  }, [form.full_name, resolvedEmail]);

  const headerSubtitleParts = [form.major.trim(), form.academic_year.trim()].filter(
    Boolean
  );

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col text-slate-100">
      <DormRoomHeader
        profile={profile}
        onlineCount={initialOnlineCount}
        isSocketConnected
      />

      <main className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        {saveError && (
          <div className="flex items-center justify-between rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-200">
            <span>{saveError}</span>
            <button
              type="button"
              onClick={() => setSaveError(null)}
              className="opacity-75 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Profile Banner & Live Editable Core Fields */}
        <section className="relative overflow-hidden rounded-[2rem] border border-white/[0.07] bg-[#131126]/85 p-6 backdrop-blur-xl sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-indigo-600/15 blur-3xl"
          />

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl border border-indigo-400/40 bg-gradient-to-br from-indigo-500/40 via-violet-600/35 to-[#181533] text-2xl font-bold text-white shadow-glow">
                {initials}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold tracking-tight text-white">
                    {form.full_name.trim() || "Your Profile"}
                    {headerSubtitleParts.length > 0 && (
                      <span className="font-medium text-slate-300">
                        {" "}
                        &mdash; {headerSubtitleParts.join(", ")}
                      </span>
                    )}
                  </h1>

                  {profile.is_verified &&
                  profile.account_type !== "OPEN_GUEST" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verified &bull; {profile.university_name}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/35 bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200">
                      <Globe className="h-3.5 w-3.5" />
                      Open Lounge
                    </span>
                  )}
                </div>

                <p className="max-w-2xl text-xs leading-relaxed text-slate-300">
                  {form.bio.trim() || "Add a short bio below so peers know your vibe."}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-slate-400">
                  {form.username.trim() && (
                    <span className="rounded-xl border border-white/[0.07] bg-white/[0.04] px-2.5 py-1 text-slate-200">
                      @{form.username.replace(/^@+/, "")}
                    </span>
                  )}
                  {form.campus_or_dorm.trim() && (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.04] px-2.5 py-1 text-indigo-200">
                      <Building2 className="h-3.5 w-3.5 text-indigo-400" />
                      {form.campus_or_dorm}
                    </span>
                  )}
                  {form.city.trim() && (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.04] px-2.5 py-1 text-slate-300">
                      <MapPin className="h-3.5 w-3.5 text-violet-400" />
                      {form.city}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Inline Live Save Status + Explicit Save Button */}
            <div className="flex shrink-0 items-center gap-3">
              {saveStatus === "saving" && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </span>
              )}
              {saveStatus === "saved" && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  Saved
                </span>
              )}

              <button
                type="button"
                disabled={saveStatus === "saving"}
                onClick={() =>
                  void persistProfile(form, { refreshRouter: true })
                }
                className="uiverse-glow-btn inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-2.5 text-xs font-bold text-white disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                Save Changes
              </button>
            </div>
          </div>

          {/* Always-Accessible Live Profile Inputs */}
          <div className="relative z-10 mt-6 grid grid-cols-1 gap-4 border-t border-white/[0.07] pt-6 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Display Name
              </label>
              <input
                type="text"
                value={form.full_name}
                onChange={(e) =>
                  setForm((p) => ({ ...p, full_name: e.target.value }))
                }
                placeholder="Your display name"
                maxLength={80}
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Username (@handle)
              </label>
              <input
                type="text"
                value={form.username}
                onChange={(e) =>
                  setForm((p) => ({ ...p, username: e.target.value }))
                }
                placeholder="username"
                maxLength={40}
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Major
              </label>
              <input
                type="text"
                value={form.major}
                onChange={(e) =>
                  setForm((p) => ({ ...p, major: e.target.value }))
                }
                placeholder="Your major or stream"
                maxLength={80}
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Academic Year
              </label>
              <input
                type="text"
                value={form.academic_year}
                onChange={(e) =>
                  setForm((p) => ({ ...p, academic_year: e.target.value }))
                }
                placeholder="e.g. Freshman, Year 2, Grad"
                maxLength={40}
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Campus / Dorm
              </label>
              <input
                type="text"
                value={form.campus_or_dorm}
                onChange={(e) =>
                  setForm((p) => ({ ...p, campus_or_dorm: e.target.value }))
                }
                placeholder="Your campus or residence hall"
                maxLength={80}
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                City
              </label>
              <input
                type="text"
                value={form.city}
                onChange={(e) =>
                  setForm((p) => ({ ...p, city: e.target.value }))
                }
                placeholder="Your city"
                maxLength={80}
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Bio
              </label>
              <input
                type="text"
                value={form.bio}
                onChange={(e) =>
                  setForm((p) => ({ ...p, bio: e.target.value }))
                }
                placeholder="Write a short bio about yourself"
                maxLength={200}
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* Main 2-Column Content Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Interest Tags + Match Preferences */}
          <div className="space-y-6 lg:col-span-7">
            {/* Interest Tags */}
            <section className="rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-6 backdrop-blur-xl">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-white">
                    <Hash className="h-4 w-4 text-indigo-400" />
                    Interest Tags
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Pick up to {BRAND_CONFIG.maxInterestTags} tags or add your
                    own.
                  </p>
                </div>
                <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-200">
                  {form.interests.length}/{BRAND_CONFIG.maxInterestTags}
                </span>
              </div>

              {/* Custom Interest Input */}
              <div className="mb-4 flex gap-2">
                <input
                  type="text"
                  value={customTagInput}
                  onChange={(e) => setCustomTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomInterest();
                    }
                  }}
                  placeholder="Type a custom interest tag..."
                  maxLength={32}
                  className="flex-1 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddCustomInterest}
                  disabled={!customTagInput.trim()}
                  className="inline-flex items-center gap-1 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {allSelectableTags.map((tag) => {
                  const selected = form.interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleInterest(tag)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        selected
                          ? "border border-indigo-400/50 bg-gradient-to-r from-indigo-500/30 to-violet-500/30 text-white shadow-glow"
                          : "border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-white/20 hover:bg-white/[0.08]"
                      }`}
                    >
                      {selected && <Check className="h-3 w-3 text-emerald-300" />}
                      <span>{tag}</span>
                      {selected && <X className="h-3 w-3 opacity-70" />}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Match Preferences */}
            <section className="rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-6 backdrop-blur-xl">
              <div className="mb-4">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <Compass className="h-4 w-4 text-violet-400" />
                  Match Preferences
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Optional preferences saved directly to your account.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Target Year
                  </label>
                  <input
                    type="text"
                    list="target-year-options"
                    value={form.target_year}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, target_year: e.target.value }))
                    }
                    placeholder="Any year (optional)"
                    maxLength={60}
                    className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                  <datalist id="target-year-options">
                    <option value="Any Year" />
                    <option value="Year 1 – Year 2" />
                    <option value="Year 2 – Year 4" />
                    <option value="Senior & Grad" />
                  </datalist>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Dorm / Location Preference
                  </label>
                  <input
                    type="text"
                    value={form.dorm_preference}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        dorm_preference: e.target.value,
                      }))
                    }
                    placeholder="Same campus, city, or open (optional)"
                    maxLength={80}
                    className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Open Topics
                  </label>
                  <input
                    type="text"
                    value={form.open_topics}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, open_topics: e.target.value }))
                    }
                    placeholder="Topics you enjoy chatting about (optional)"
                    maxLength={140}
                    className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="mb-2 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-300">
                      Vibe Intent (Optional)
                    </label>
                    {form.vibe_intent && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({ ...p, vibe_intent: null }))
                        }
                        className="text-[11px] text-slate-400 hover:text-white"
                      >
                        Clear selection
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {VIBE_INTENTS.map((item) => {
                      const active = form.vibe_intent === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              vibe_intent: active ? null : item.value,
                            }))
                          }
                          className={`rounded-2xl border p-3 text-left transition-all ${
                            active
                              ? "border-violet-400/50 bg-violet-500/15 shadow-glow-violet"
                              : "border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]"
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

          {/* Right Column: Friends List, Real Milestones, Connected Accounts */}
          <div className="space-y-6 lg:col-span-5">
            {/* Friends List */}
            <section className="rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-6 backdrop-blur-xl">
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
                <div className="rounded-2xl border border-dashed border-white/[0.1] bg-white/[0.02] p-5 text-center">
                  <p className="text-xs font-medium text-slate-300">
                    No accepted friends yet
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Add peers from 1-on-1 matches to unlock Friend Vaults and
                    group chats.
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
                      className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/35 to-violet-500/35 text-xs font-bold text-white">
                          {friend.peer.full_name.slice(0, 2).toUpperCase()}
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-[#131126] ${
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
                            {friend.peer.university_name || "Open Lounge"}{" "}
                            &bull;{" "}
                            {friend.peer.is_online ? "Online" : "Offline"}
                          </p>
                        </div>
                      </div>
                      <Link
                        href="/chat"
                        className="shrink-0 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-1.5 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
                      >
                        Message
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Real Milestones Shelf */}
            <section className="rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-6 backdrop-blur-xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <Award className="h-4 w-4 text-amber-300" />
                  Milestones
                </h2>
                <span className="text-[11px] text-slate-400">
                  {unlockedMilestones.length} Unlocked
                </span>
              </div>

              {unlockedMilestones.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/[0.1] bg-white/[0.02] p-5 text-center text-xs text-slate-400">
                  No milestones unlocked yet
                </div>
              ) : (
                <div className="space-y-3">
                  {unlockedMilestones.map((badge) => {
                    const Icon = badge.icon;
                    return (
                      <div
                        key={badge.id}
                        className={`flex items-center gap-3 rounded-2xl border bg-gradient-to-r p-3.5 ${badge.accent}`}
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
              )}
            </section>

            {/* Connected Accounts & Optional Social Links */}
            <section className="rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-6 backdrop-blur-xl">
              <div className="mb-4">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <Link2 className="h-4 w-4 text-indigo-400" />
                  Connected Account &amp; Links
                </h2>
              </div>

              <div className="space-y-3 text-xs">
                {/* Real Authenticated Email */}
                <div className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Mail className="h-4 w-4 shrink-0 text-emerald-400" />
                    <div className="min-w-0">
                      <p className="font-semibold text-white">
                        Account Email
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {resolvedEmail || "Signed in"}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    Connected
                  </span>
                </div>

                {/* Optional GitHub Handle/URL */}
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <label className="font-semibold text-white">
                      GitHub (Optional)
                    </label>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        form.github_handle.trim()
                          ? "border border-indigo-400/35 bg-indigo-500/20 text-indigo-200"
                          : "border border-white/10 bg-white/[0.04] text-slate-400"
                      }`}
                    >
                      {form.github_handle.trim() ? "Saved" : "Not added"}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={form.github_handle}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, github_handle: e.target.value }))
                    }
                    placeholder="GitHub username or URL"
                    maxLength={120}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>

                {/* Optional Spotify Handle/URL */}
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <label className="font-semibold text-white">
                      Spotify (Optional)
                    </label>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        form.spotify_handle.trim()
                          ? "border border-emerald-400/35 bg-emerald-500/20 text-emerald-200"
                          : "border border-white/10 bg-white/[0.04] text-slate-400"
                      }`}
                    >
                      {form.spotify_handle.trim() ? "Saved" : "Not added"}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={form.spotify_handle}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        spotify_handle: e.target.value,
                      }))
                    }
                    placeholder="Spotify profile URL or handle"
                    maxLength={120}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
