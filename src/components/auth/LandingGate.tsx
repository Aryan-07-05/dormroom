"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Globe2,
  Headphones,
  Loader2,
  LogOut,
  MailCheck,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { createClient } from "@/lib/supabase/client";
import { inspectStudentDomain, verifyStudentDomain } from "@/lib/verify-student-domain";
import { BrandMark } from "@/components/ui/BrandMark";
import { FallbackVerificationModal } from "@/components/auth/FallbackVerificationModal";

interface LandingGateProps {
  initialError?: string | null;
  pendingProfileUniversity?: string | null;
  restrictedNotice?: string | null;
}

export function LandingGate({
  initialError,
  pendingProfileUniversity,
  restrictedNotice,
}: LandingGateProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [email, setEmail] = useState("");
  const [authMode, setAuthMode] = useState<"student" | "open_lounge">("student");
  const [otpCode, setOtpCode] = useState("");
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [detectedUniversity, setDetectedUniversity] = useState<string>("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ?? null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isFallbackModalOpen, setIsFallbackModalOpen] = useState(false);

  const liveDomainCheck = useMemo(() => inspectStudentDomain(email), [email]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const sendOtpToEmail = async (targetEmail: string) => {
    setErrorMessage(null);
    setStatusMessage(null);

    const normalizedEmail = targetEmail.trim().toLowerCase();

    let universityName = "Open Lounge";
    if (authMode === "student") {
      const check = verifyStudentDomain(normalizedEmail);
      if (!check.isValid) {
        setErrorMessage(
          "That doesn't match a supported university email domain (.edu, .ac.in, .edu.au, .ac.uk, or known campuses). Use your college email, verify with your Student ID, or switch to Open Lounge below."
        );
        return;
      }
      universityName = check.universityName;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedEmail)) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    const redirectPath =
      authMode === "open_lounge"
        ? `${window.location.origin}/auth/callback?mode=open_lounge`
        : `${window.location.origin}/auth/callback`;

    setIsSendingOtp(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: redirectPath,
        },
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setOtpSentTo(normalizedEmail);
      setDetectedUniversity(universityName);
      setResendCooldown(45);
      setStatusMessage(
        `Verification code sent to ${normalizedEmail}. Enter the 6-digit OTP or open the magic link from your inbox.`
      );
    } catch {
      setErrorMessage("Network error while sending OTP. Please try again.");
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await sendOtpToEmail(email);
  };

  const handleOpenLoungeGoogleSignIn = async () => {
    setErrorMessage(null);
    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?mode=open_lounge`,
        },
      });
      if (error) {
        setErrorMessage(error.message);
        setGoogleLoading(false);
      }
    } catch {
      setErrorMessage("Could not start Google sign-in. Please try again.");
      setGoogleLoading(false);
    }
  };

  const handleVerifyOtp = async (event: FormEvent) => {
    event.preventDefault();
    if (!otpSentTo) return;

    const cleanToken = otpCode.replace(/\s+/g, "");
    if (cleanToken.length < 6) {
      setErrorMessage("Enter the 6-digit verification code from your college email.");
      return;
    }

    setErrorMessage(null);
    setIsVerifyingOtp(true);

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: otpSentTo,
        token: cleanToken,
        type: "email",
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      const userId = data.user?.id;
      if (!userId) {
        setErrorMessage("Verification succeeded, but no user session was created.");
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("id, is_verified, account_type")
        .eq("id", userId)
        .maybeSingle();

      if (!profile) {
        router.push(
          authMode === "open_lounge"
            ? "/onboarding?mode=open_lounge"
            : "/onboarding"
        );
      } else if (profile.is_verified || profile.account_type === "OPEN_GUEST") {
        router.push("/lobby");
      } else {
        router.push("/pending-verification");
      }
      router.refresh();
    } catch {
      setErrorMessage("Could not verify OTP code. Please try again.");
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleSignOutPending = async () => {
    setIsSigningOut(true);
    await supabase.auth.signOut();
    router.refresh();
    setIsSigningOut(false);
  };

  return (
    <div className="bg-campus-grid relative min-h-screen overflow-hidden">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-6 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex items-center justify-between">
          <BrandMark />
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Verified Students Only</span>
          </div>
        </header>

        {/* Main Content */}
        <main className="my-auto grid items-center gap-10 py-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Hero Column */}
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Campus-First Audio & Video Common Room</span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl sm:leading-[1.12]">
              Meet real college peers{" "}
              <span className="bg-gradient-to-r from-indigo-400 via-indigo-300 to-emerald-400 bg-clip-text text-transparent">
                on your campus &amp; worldwide.
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              {BRAND_CONFIG.tagline} Jump into spontaneous 1-on-1 conversations
              with verified students for late-night study sprints, project
              brainstorms, or making new friends across campuses.
            </p>

            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-800/80 bg-surface/80 p-4 backdrop-blur">
                <Headphones className="mb-2.5 h-5 w-5 text-indigo-400" />
                <h2 className="text-sm font-semibold text-white">
                  Blind-Vibe Audio
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Start voice-first by shared interests before turning on video.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800/80 bg-surface/80 p-4 backdrop-blur">
                <BookOpen className="mb-2.5 h-5 w-5 text-emerald-400" />
                <h2 className="text-sm font-semibold text-white">
                  Campus or Global
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Switch between your own university or peers across the globe.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800/80 bg-surface/80 p-4 backdrop-blur">
                <Users className="mb-2.5 h-5 w-5 text-indigo-300" />
                <h2 className="text-sm font-semibold text-white">
                  Zero Randos
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Every member passes domain OTP or manual Student ID verification.
                </p>
              </div>
            </div>
          </div>

          {/* Right Auth Gate Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-slate-800 bg-surface/95 p-6 shadow-2xl backdrop-blur sm:p-7">
              {restrictedNotice ? (
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Account Restricted</span>
                  </div>
                  <h2 className="text-xl font-bold text-white">
                    Lobby access unavailable
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-300">
                    {restrictedNotice}
                  </p>
                  <button
                    type="button"
                    onClick={handleSignOutPending}
                    disabled={isSigningOut}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              ) : pendingProfileUniversity ? (
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Pending Verification</span>
                  </div>
                  <h2 className="text-xl font-bold text-white">
                    Your ID review is in progress
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-400">
                    Your account for{" "}
                    <span className="font-medium text-slate-200">
                      {pendingProfileUniversity}
                    </span>{" "}
                    currently has{" "}
                    <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-slate-200">
                      is_verified = false
                    </code>
                    . Lobby access unlocks as soon as verification completes.
                  </p>
                  <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
                    <Link
                      href="/pending-verification"
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
                    >
                      View Status
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOutPending}
                      disabled={isSigningOut}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign out
                    </button>
                  </div>
                </div>
              ) : !otpSentTo ? (
                <>
                  <div className="mb-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                        {authMode === "open_lounge"
                          ? "Open Lounge Access"
                          : "Student Verification Gate"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Globe2 className="h-3.5 w-3.5" />
                        {authMode === "open_lounge"
                          ? "Everyone • No ID"
                          : "Global & India"}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-xl font-bold text-white">
                      {authMode === "open_lounge"
                        ? "Continue with any email"
                        : "Enter your college email"}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {authMode === "open_lounge"
                        ? "Join Open Lounge hangouts with any personal email — no student ID required. Verified campus rooms stay reserved for verified college emails."
                        : "We'll send a one-time verification code to confirm you belong to a university campus."}
                    </p>
                  </div>

                  <form onSubmit={handleEmailSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="student-email"
                        className="mb-1.5 block text-xs font-medium text-slate-300"
                      >
                        {authMode === "open_lounge"
                          ? "Email Address"
                          : "University Email Address"}
                      </label>
                      <input
                        id="student-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        placeholder={
                          authMode === "open_lounge"
                            ? "you@gmail.com"
                            : "you@stanford.edu or you@iitb.ac.in"
                        }
                        className="w-full rounded-xl border border-slate-800 bg-canvas px-3.5 py-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />

                      {authMode === "student" &&
                        email.includes("@") &&
                        liveDomainCheck.domain && (
                          <div className="mt-2">
                            {liveDomainCheck.isValid ? (
                              <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {liveDomainCheck.isGenericMatch
                                    ? `Academic domain recognized (${liveDomainCheck.domain})`
                                    : `Verified Campus: ${liveDomainCheck.universityName}`}
                                </span>
                              </div>
                            ) : (
                              <p className="text-xs text-amber-300/90">
                                Not a recognized university domain yet. Use your
                                campus email, Student ID fallback, or Open
                                Lounge.
                              </p>
                            )}
                          </div>
                        )}
                    </div>

                    {errorMessage && (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-300">
                        {errorMessage}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSendingOtp || googleLoading}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-glow transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSendingOtp ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Sending OTP...
                        </>
                      ) : (
                        <>
                          {authMode === "open_lounge"
                            ? "Continue to Open Lounge"
                            : "Continue with College Email"}
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </form>

                  {authMode === "open_lounge" && (
                    <>
                      <div className="my-4 flex items-center gap-3">
                        <div className="h-px flex-1 bg-slate-800" />
                        <span className="text-[11px] uppercase tracking-wider text-slate-500">
                          or
                        </span>
                        <div className="h-px flex-1 bg-slate-800" />
                      </div>

                      <button
                        type="button"
                        onClick={handleOpenLoungeGoogleSignIn}
                        disabled={googleLoading || isSendingOtp}
                        className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-800 bg-canvas px-4 py-3 text-sm font-semibold text-white transition hover:border-slate-700 hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {googleLoading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin text-slate-300" />
                            <span>Redirecting to Google...</span>
                          </>
                        ) : (
                          <>
                            <svg
                              className="h-4 w-4 shrink-0"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <path
                                fill="#4285F4"
                                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                              />
                              <path
                                fill="#34A853"
                                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                              />
                              <path
                                fill="#EA4335"
                                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                              />
                            </svg>
                            <span>Continue with Google</span>
                          </>
                        )}
                      </button>
                    </>
                  )}

                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-800" />
                    <span className="text-[11px] uppercase tracking-wider text-slate-500">
                      or
                    </span>
                    <div className="h-px flex-1 bg-slate-800" />
                  </div>

                  <div className="space-y-2.5">
                    {authMode === "student" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode("open_lounge");
                            setErrorMessage(null);
                          }}
                          className="w-full rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-4 py-2.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/20"
                        >
                          Continue without a student ID (Open Lounge)
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsFallbackModalOpen(true)}
                          className="w-full rounded-xl border border-slate-800 bg-surface-elevated/60 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 hover:text-white"
                        >
                          My college doesn&apos;t issue student emails
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode("student");
                          setErrorMessage(null);
                        }}
                        className="w-full rounded-xl border border-slate-800 bg-surface-elevated/60 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 hover:text-white"
                      >
                        Have a college email? Verify as a Student
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                    <MailCheck className="h-3.5 w-3.5" />
                    <span>
                      {authMode === "open_lounge"
                        ? "Open Lounge • No ID Needed"
                        : detectedUniversity}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-xl font-bold text-white">
                      {authMode === "open_lounge"
                        ? "Check your email inbox"
                        : "Check your college inbox"}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {statusMessage}
                    </p>
                  </div>

                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div>
                      <label
                        htmlFor="otp-code"
                        className="mb-1.5 block text-xs font-medium text-slate-300"
                      >
                        6-Digit Verification Code
                      </label>
                      <input
                        id="otp-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={8}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="123456"
                        className="w-full rounded-xl border border-slate-800 bg-canvas px-4 py-3 text-center text-lg font-semibold tracking-[0.35em] text-white placeholder:tracking-normal placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>

                    {errorMessage && (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                        {errorMessage}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isVerifyingOtp}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-glow-emerald transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isVerifyingOtp ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Verifying Code...
                        </>
                      ) : (
                        <>
                          Verify &amp; Enter {BRAND_CONFIG.name}
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </form>

                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSentTo(null);
                        setOtpCode("");
                        setErrorMessage(null);
                      }}
                      className="text-slate-400 transition hover:text-white"
                    >
                      Use a different email
                    </button>

                    <button
                      type="button"
                      disabled={resendCooldown > 0 || isSendingOtp}
                      onClick={() => sendOtpToEmail(otpSentTo)}
                      className="font-medium text-indigo-400 transition hover:text-indigo-300 disabled:cursor-not-allowed disabled:text-slate-600"
                    >
                      {resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : "Resend code"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <p className="mt-4 text-center text-xs text-slate-500">
              Supports global .edu, .ac.uk, .edu.au, .ac.in, and major
              Indian &amp; international campuses.
            </p>
          </div>
        </main>
      </div>

      <FallbackVerificationModal
        isOpen={isFallbackModalOpen}
        onClose={() => setIsFallbackModalOpen(false)}
      />
    </div>
  );
}
