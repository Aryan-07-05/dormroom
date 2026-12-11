"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  AtSign,
  BookOpenCheck,
  Check,
  Globe2,
  GraduationCap,
  Loader2,
  MapPin,
  Plus,
  School,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import {
  BRAND_CONFIG,
  INTEREST_SUGGESTIONS,
  VIBE_INTENTS,
} from "@/config/brand";
import { createClient } from "@/lib/supabase/client";
import type { AccountType, VibeIntent } from "@/types/database";
import { BrandMark } from "@/components/ui/BrandMark";

interface OnboardingFormProps {
  userId: string;
  email: string;
  accountType: AccountType;
  detectedUniversityName: string;
  detectedDomain: string;
  isGenericDomain: boolean;
  countryHint: string;
}

const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;
const CURRENT_YEAR = new Date().getFullYear();
const GRADUATION_YEARS = Array.from({ length: 8 }, (_, idx) => CURRENT_YEAR + idx);

export function OnboardingForm({
  userId,
  email,
  accountType,
  detectedUniversityName,
  detectedDomain,
  isGenericDomain,
  countryHint,
}: OnboardingFormProps) {
  const isOpenGuest = accountType === "OPEN_GUEST";
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [universityName, setUniversityName] = useState(detectedUniversityName);
  const [city, setCity] = useState("");
  const [country, setCountry] = useState(countryHint);
  const [major, setMajor] = useState("");
  const [graduationYear, setGraduationYear] = useState<number>(CURRENT_YEAR + 2);
  const [interests, setInterests] = useState<string[]>([]);
  const [customInterest, setCustomInterest] = useState("");
  const [vibeIntent, setVibeIntent] = useState<VibeIntent>("Friends & Hangouts");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toggleInterest = (tag: string) => {
    setErrorMessage(null);
    setInterests((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((item) => item !== tag);
      }
      if (prev.length >= BRAND_CONFIG.maxInterestTags) {
        return prev;
      }
      return [...prev, tag];
    });
  };

  const addCustomInterest = () => {
    const cleaned = customInterest.trim();
    if (!cleaned) return;
    if (cleaned.length > 24) {
      setErrorMessage("Interest tags should be 24 characters or fewer.");
      return;
    }
    if (interests.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
      setCustomInterest("");
      return;
    }
    if (interests.length >= BRAND_CONFIG.maxInterestTags) {
      setErrorMessage(
        `You can pick up to ${BRAND_CONFIG.maxInterestTags} interest tags.`
      );
      return;
    }
    setInterests((prev) => [...prev, cleaned]);
    setCustomInterest("");
    setErrorMessage(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = fullName.trim();
    const normalizedUsername = username.trim().toLowerCase();
    const trimmedUniversity = universityName.trim();
    const trimmedCity = city.trim();
    const trimmedCountry = country.trim();
    const trimmedMajor = major.trim();

    if (!trimmedName) {
      setErrorMessage("Please enter your full name.");
      return;
    }

    if (!USERNAME_REGEX.test(normalizedUsername)) {
      setErrorMessage(
        "Username must be 3–20 characters using lowercase letters, numbers, or underscores."
      );
      return;
    }

    if (!isOpenGuest && !trimmedUniversity) {
      setErrorMessage("Please confirm your university name.");
      return;
    }

    if (!trimmedCity || !trimmedCountry || (!isOpenGuest && !trimmedMajor)) {
      setErrorMessage(
        isOpenGuest
          ? "Please fill in your city and country."
          : "Please fill in your city, country, and major/stream."
      );
      return;
    }

    if (interests.length === 0) {
      setErrorMessage("Pick at least 1 interest tag to help match conversations.");
      return;
    }

    setIsSubmitting(true);

    try {
      const { error } = await supabase.from("profiles").insert({
        id: userId,
        email,
        full_name: trimmedName,
        username: normalizedUsername,
        account_type: accountType,
        university_name: isOpenGuest ? null : trimmedUniversity,
        university_domain: isOpenGuest ? null : detectedDomain || null,
        city: trimmedCity,
        country: trimmedCountry,
        major_or_stream: isOpenGuest ? null : trimmedMajor,
        graduation_year: isOpenGuest ? null : graduationYear,
        interests,
        vibe_intent: vibeIntent,
        is_verified: !isOpenGuest,
        is_online: true,
      });

      if (error) {
        if (error.code === "23505") {
          setErrorMessage(
            `@${normalizedUsername} is already taken. Try a different username.`
          );
        } else {
          setErrorMessage(error.message);
        }
        return;
      }

      router.push("/lobby");
      router.refresh();
    } catch {
      setErrorMessage("Could not save your profile. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const isUniversityEditable = isGenericDomain || !detectedUniversityName;

  return (
    <div className="bg-campus-grid min-h-screen px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <header className="mb-6 flex items-center justify-between">
          <BrandMark size="sm" />
          {isOpenGuest ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
              <Globe2 className="h-3.5 w-3.5" />
              <span>Open Lounge &bull; Everyone</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Email Verified</span>
            </div>
          )}
        </header>

        <div className="rounded-3xl border border-slate-800 bg-surface/95 p-5 shadow-2xl backdrop-blur sm:p-8">
          <div className="mb-6">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              {isOpenGuest
                ? "Open Lounge Profile Setup"
                : "Student Profile Setup"}
            </span>
            <h1 className="mt-1.5 text-2xl font-bold text-white">
              Welcome to {BRAND_CONFIG.name}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {isOpenGuest
                ? "Set up your Open Lounge card — no student ID required. Signed in as "
                : "Set up your campus card so peers know who they're hanging out with. Signed in as "}
              <span className="font-medium text-slate-200">{email}</span>.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Identity */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="full-name"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Full Name *
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full rounded-xl border border-slate-800 bg-canvas py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="username"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Username *
                </label>
                <div className="relative">
                  <AtSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) =>
                      setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                    }
                    placeholder="aarav_cs27"
                    maxLength={20}
                    className="w-full rounded-xl border border-slate-800 bg-canvas py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>
            </div>

            {/* University (Student accounts only) */}
            {!isOpenGuest && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="university-name"
                    className="block text-xs font-medium text-slate-300"
                  >
                    University Name *
                  </label>
                  <span className="text-[11px] font-medium text-emerald-400">
                    {isUniversityEditable
                      ? "Generic academic domain — editable"
                      : "Auto-detected from campus domain"}
                  </span>
                </div>
                <div className="relative">
                  <School className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="university-name"
                    type="text"
                    required={!isOpenGuest}
                    readOnly={!isUniversityEditable}
                    value={universityName}
                    onChange={(e) => setUniversityName(e.target.value)}
                    placeholder="Enter your university name"
                    className={`w-full rounded-xl border py-2.5 pl-9 pr-3 text-sm focus:outline-none ${
                      isUniversityEditable
                        ? "border-slate-800 bg-canvas text-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                        : "cursor-default border-emerald-500/30 bg-emerald-500/5 text-emerald-100"
                    }`}
                  />
                </div>
              </div>
            )}

            {/* Location */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="city"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  City *
                </label>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Mumbai"
                    className="w-full rounded-xl border border-slate-800 bg-canvas py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="country"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Country *
                </label>
                <input
                  id="country"
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="India"
                  className="w-full rounded-xl border border-slate-800 bg-canvas px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            {/* Academic details (Student accounts only) */}
            {!isOpenGuest && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="major"
                    className="mb-1.5 block text-xs font-medium text-slate-300"
                  >
                    Major / Stream *
                  </label>
                  <div className="relative">
                    <BookOpenCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      id="major"
                      type="text"
                      required={!isOpenGuest}
                      value={major}
                      onChange={(e) => setMajor(e.target.value)}
                      placeholder="Computer Science & Engineering"
                      className="w-full rounded-xl border border-slate-800 bg-canvas py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="graduation-year"
                    className="mb-1.5 block text-xs font-medium text-slate-300"
                  >
                    Grad Year *
                  </label>
                  <div className="relative">
                    <GraduationCap className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <select
                      id="graduation-year"
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(Number(e.target.value))}
                      className="w-full appearance-none rounded-xl border border-slate-800 bg-canvas py-2.5 pl-9 pr-3 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      {GRADUATION_YEARS.map((year) => (
                        <option key={year} value={year}>
                          Class of {year}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Interest tags (max 5) */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">
                  Interests (pick up to {BRAND_CONFIG.maxInterestTags}) *
                </span>
                <span className="text-xs font-semibold text-indigo-400">
                  {interests.length}/{BRAND_CONFIG.maxInterestTags} selected
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {INTEREST_SUGGESTIONS.map((tag) => {
                  const isSelected = interests.includes(tag);
                  const isDisabled =
                    !isSelected &&
                    interests.length >= BRAND_CONFIG.maxInterestTags;

                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => toggleInterest(tag)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        isSelected
                          ? "border-indigo-400 bg-indigo-500/20 text-indigo-200"
                          : "border-slate-800 bg-canvas text-slate-400 hover:border-slate-700 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3 text-indigo-300" />}
                      {tag}
                    </button>
                  );
                })}

                {interests
                  .filter(
                    (item) =>
                      !(INTEREST_SUGGESTIONS as readonly string[]).includes(item)
                  )
                  .map((customTag) => (
                    <button
                      key={customTag}
                      type="button"
                      onClick={() => toggleInterest(customTag)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200"
                    >
                      <Check className="h-3 w-3" />
                      {customTag}
                    </button>
                  ))}
              </div>

              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={customInterest}
                  onChange={(e) => setCustomInterest(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomInterest();
                    }
                  }}
                  placeholder="Add a custom interest (e.g. Debate, Rowing)"
                  className="flex-1 rounded-xl border border-slate-800 bg-canvas px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addCustomInterest}
                  disabled={interests.length >= BRAND_CONFIG.maxInterestTags}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-surface-elevated px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </div>

            {/* Subtle Vibe Intent */}
            <div>
              <div className="mb-2 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                <span className="text-xs font-medium text-slate-300">
                  Subtle Profile Tag (Vibe Intent)
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {VIBE_INTENTS.map((option) => {
                  const active = vibeIntent === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setVibeIntent(option.value)}
                      className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                        active
                          ? "border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500/40"
                          : "border-slate-800 bg-canvas/80 hover:border-slate-700"
                      }`}
                    >
                      <span
                        className={`text-xs font-semibold ${
                          active ? "text-white" : "text-slate-200"
                        }`}
                      >
                        {option.label}
                      </span>
                      <span className="mt-1 text-[11px] leading-relaxed text-slate-400">
                        {option.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMessage && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-3.5 text-sm font-semibold text-white shadow-glow transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating your campus profile...
                </>
              ) : (
                <>
                  Complete Setup &amp; Enter Lobby
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
