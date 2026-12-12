"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Socket } from "socket.io-client";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Check,
  Clock,
  Flag,
  Flame,
  Globe2,
  GraduationCap,
  Headphones,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Send,
  ShieldCheck,
  SkipForward,
  Smile,
  Sparkles,
  Unlock,
  UserPlus,
  Video,
  X,
} from "lucide-react";
import { useBlindVibeCall } from "@/hooks/useBlindVibeCall";
import type {
  PartnerLeftReason,
  RoomFriendState,
} from "@/hooks/useMatchmakingSocket";
import { createClient } from "@/lib/supabase/client";
import type { MatchFoundPayload, RoomChatMessage } from "@/types/database";

interface LiveHangoutRoomProps {
  socket: Socket | null;
  currentUserId: string;
  room: MatchFoundPayload;
  messages: RoomChatMessage[];
  partnerLeftReason: PartnerLeftReason;
  roomFriendState: RoomFriendState;
  incomingFriendshipId: string | null;
  videoUnlockEnabled: boolean;
  onSendMessage: (text: string) => void;
  onSendFriendRequest: () => void;
  onAcceptFriendRequest: (params: {
    friendshipId?: string;
    requesterId?: string;
  }) => void;
  onSkipMatch: () => void;
  onEndSession: () => void;
}

const REPORT_REASONS = [
  "Inappropriate behavior",
  "Harassment or hate speech",
  "Spam or non-student",
  "Other",
] as const;

const MATCH_ICEBREAKERS = [
  "If you could only eat at one campus spot for a year, which one?",
  "What is the hardest class you survived so far?",
  "Night owl library grind or early morning coffee person?",
  "What side project or hobby are you obsessed with right now?",
] as const;

const QUICK_REACTIONS = ["👋", "🔥", "😂", "☕", "🎉"] as const;
const WAVEFORM_MULTIPLIERS = [0.45, 0.75, 1, 0.85, 0.55] as const;

function AudioWaveform({
  label,
  level,
  muted,
  accent,
}: {
  label: string;
  level: number;
  muted?: boolean;
  accent: "indigo" | "emerald";
}) {
  const barColor = muted
    ? "bg-slate-600"
    : accent === "indigo"
    ? "bg-violet-400"
    : "bg-emerald-400";

  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/[0.08] bg-black/35 px-4 py-3 backdrop-blur-md">
      <div className="flex h-8 items-end gap-1" aria-hidden="true">
        {WAVEFORM_MULTIPLIERS.map((mult, idx) => {
          const activeRatio = muted ? 0.12 : Math.max(0.18, level * mult);
          const heightPx = Math.round(6 + activeRatio * 24);
          return (
            <span
              key={idx}
              style={{ height: `${heightPx}px` }}
              className={`w-1.5 rounded-full transition-all duration-100 ${barColor}`}
            />
          );
        })}
      </div>
      <span className="text-[11px] font-medium text-slate-300">
        {label} {muted ? "(Muted)" : ""}
      </span>
    </div>
  );
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function LiveHangoutRoom({
  socket,
  currentUserId,
  room,
  messages,
  partnerLeftReason,
  roomFriendState,
  incomingFriendshipId,
  videoUnlockEnabled,
  onSendMessage,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onSkipMatch,
  onEndSession,
}: LiveHangoutRoomProps) {
  const supabase = useMemo(() => createClient(), []);
  const [draft, setDraft] = useState("");
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isReactionsOpen, setIsReactionsOpen] = useState(false);
  const [floatingReaction, setFloatingReaction] = useState<string | null>(null);
  const [icebreakerIdx, setIcebreakerIdx] = useState(0);
  const [callSeconds, setCallSeconds] = useState(0);

  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const {
    localVideoRef,
    remoteVideoRef,
    remoteAudioRef,
    callState,
    mediaNotice,
    mediaError,
    isMicMuted,
    isCameraOff,
    hasCameraTrack,
    secondsRemaining,
    hasRequestedVideo,
    partnerWantsVideo,
    isVideoUnlocked,
    localAudioLevel,
    remoteAudioLevel,
    toggleMic,
    toggleCamera,
    requestVideoUnlock,
    cleanupCall,
  } = useBlindVibeCall({
    socket,
    roomId: room.roomId,
    isInitiator: room.isInitiator,
    partnerLeft: Boolean(partnerLeftReason),
  });

  useEffect(() => {
    if (partnerLeftReason) return;
    setCallSeconds(0);
    const interval = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [room.roomId, partnerLeftReason]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isChatOpen]);

  const handleSubmitChat = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || partnerLeftReason) return;
    onSendMessage(draft);
    setDraft("");
  };

  const handleQuickReaction = (emoji: string) => {
    setFloatingReaction(emoji);
    setIsReactionsOpen(false);
    if (!partnerLeftReason) {
      onSendMessage(emoji);
    }
    setTimeout(() => {
      setFloatingReaction((prev) => (prev === emoji ? null : prev));
    }, 1800);
  };

  const handleSkip = () => {
    cleanupCall();
    onSkipMatch();
  };

  const handleEnd = () => {
    cleanupCall();
    onEndSession();
  };

  const handleReportSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setReportError(null);
    setIsSubmittingReport(true);

    try {
      const { error } = await supabase.from("reports").insert({
        reporter_id: currentUserId,
        reported_id: room.partner.id,
        reason: reportReason,
      });

      if (error) {
        setReportError(error.message);
        setIsSubmittingReport(false);
        return;
      }

      setIsReportOpen(false);
      cleanupCall();
      onSkipMatch();
    } catch {
      setReportError("Could not submit report. Please try again.");
      setIsSubmittingReport(false);
    }
  };

  const { partner } = room;
  const partnerSubtitle = partner.major_or_stream
    ? partner.major_or_stream
    : "Open Lounge";

  return (
    <div className="space-y-4 pb-20">
      {/* Hidden audio element ensures remote voice plays continuously in Blind-Vibe mode */}
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        muted={isVideoUnlocked}
        className="hidden"
      />

      {/* Page 4 Connected Match Header */}
      <section className="glass-panel rounded-2xl px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.85)]" />
            <h1 className="text-sm font-bold text-white sm:text-base">
              Connected Match with {partner.full_name} ({partnerSubtitle})
            </h1>
            {partner.is_verified && partner.account_type !== "OPEN_GUEST" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                {partner.university_name}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200">
                <Globe2 className="h-3 w-3" />
                Open Lounge
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
              <Sparkles className="h-3 w-3" />
              {partner.vibe_intent}
            </span>
            <button
              type="button"
              onClick={() => setIsReportOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
            >
              <Flag className="h-3.5 w-3.5" />
              Report
            </button>
          </div>
        </div>

        {/* Report Drawer */}
        {isReportOpen && (
          <form
            onSubmit={handleReportSubmit}
            className="mt-3 space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
              <AlertTriangle className="h-4 w-4" />
              <span>Report {partner.full_name} &amp; skip to next match</span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {REPORT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setReportReason(reason)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                    reportReason === reason
                      ? "border-rose-400 bg-rose-500/15 font-medium text-white"
                      : "border-white/10 bg-canvas text-slate-400 hover:border-white/20"
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>

            {reportError && (
              <p className="text-xs text-rose-300">{reportError}</p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="rounded-xl border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingReport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-60"
              >
                {isSubmittingReport && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Submit Report &amp; Skip
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Partner Left Banner */}
      {partnerLeftReason && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 sm:flex-row sm:items-center">
          <p className="text-xs font-medium text-amber-200">
            {partnerLeftReason === "skipped"
              ? `${partner.full_name} moved on to the next match.`
              : partnerLeftReason === "disconnected"
              ? `${partner.full_name} disconnected from the room.`
              : `${partner.full_name} ended the hangout.`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSkip}
              className="rounded-xl bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400"
            >
              Find Next Match
            </button>
            <button
              type="button"
              onClick={handleEnd}
              className="rounded-xl border border-white/15 bg-canvas px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              Back to Lobby
            </button>
          </div>
        </div>
      )}

      {/* Media Notices / Errors */}
      {mediaError && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-200">
          {mediaError}
        </div>
      )}
      {mediaNotice && !mediaError && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {mediaNotice}
        </div>
      )}

      {/* Split-Screen 50/50 Video / Blind-Vibe Stage */}
      <section className="glass-panel-strong relative overflow-hidden rounded-3xl p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                callState === "connected"
                  ? "bg-emerald-400"
                  : callState === "failed"
                  ? "bg-rose-400"
                  : "animate-pulse bg-violet-400"
              }`}
            />
            <span className="text-xs font-semibold text-slate-200">
              {isVideoUnlocked
                ? callState === "failed"
                  ? "Video Revealed — P2P Connection Failed"
                  : callState === "connecting"
                  ? "Video Revealed — Reconnecting P2P..."
                  : "Video Revealed — P2P Live"
                : callState === "connected"
                ? "Blind-Vibe Audio Connected"
                : callState === "connecting"
                ? "Connecting P2P Audio..."
                : callState === "failed"
                ? "P2P Connection Failed"
                : callState === "disconnected"
                ? "Call Ended"
                : "Initializing Audio..."}
            </span>
          </div>

          {!isVideoUnlocked && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-3 py-1 font-mono text-xs font-semibold text-violet-200">
              <Clock className="h-3.5 w-3.5" />
              {secondsRemaining > 0
                ? `Blind Vibe ${formatCountdown(secondsRemaining)}`
                : "Video Unlock Ready"}
            </span>
          )}
        </div>

        {/* 50/50 Dual Rounded Frames */}
        <div className="relative grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Left Frame: Local User */}
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-indigo-400/30 bg-[#090814] shadow-glow">
            {isVideoUnlocked && hasCameraTrack && !isCameraOff ? (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full scale-x-[-1] object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-3 p-4">
                <AudioWaveform
                  label="You"
                  level={localAudioLevel}
                  muted={isMicMuted}
                  accent="indigo"
                />
                {isVideoUnlocked && (
                  <span className="text-[11px] text-slate-400">
                    Camera Off
                  </span>
                )}
              </div>
            )}

            <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
              You
            </span>
          </div>

          {/* Right Frame: Matched Peer */}
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-emerald-400/30 bg-[#090814] shadow-glow-emerald">
            {isVideoUnlocked ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-3 p-4 text-center">
                <AudioWaveform
                  label={partner.full_name.split(" ")[0]}
                  level={remoteAudioLevel}
                  muted={Boolean(partnerLeftReason)}
                  accent="emerald"
                />
                {partnerWantsVideo && !hasRequestedVideo && (
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-200">
                    {partner.full_name.split(" ")[0]} wants to reveal video!
                  </span>
                )}
              </div>
            )}

            <div className="absolute left-3 top-3 flex items-center gap-2">
              <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
                {partner.full_name}
              </span>
              <span className="hidden items-center gap-1 rounded-full border border-white/10 bg-black/55 px-2 py-0.5 text-[10px] text-slate-300 backdrop-blur-md sm:inline-flex">
                <MapPin className="h-2.5 w-2.5 text-emerald-400" />
                {partner.city}
              </span>
            </div>

            {!isVideoUnlocked && (
              <div className="absolute bottom-3 right-3">
                <button
                  type="button"
                  disabled={
                    !videoUnlockEnabled ||
                    secondsRemaining > 0 ||
                    hasRequestedVideo ||
                    Boolean(partnerLeftReason)
                  }
                  onClick={requestVideoUnlock}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold backdrop-blur-md transition ${
                    !videoUnlockEnabled || secondsRemaining > 0
                      ? "cursor-not-allowed border border-white/10 bg-black/55 text-slate-400"
                      : hasRequestedVideo
                      ? "border border-indigo-400/40 bg-indigo-500/25 text-indigo-100"
                      : "bg-emerald-500 text-slate-950 shadow-glow-emerald hover:bg-emerald-400"
                  }`}
                >
                  {!videoUnlockEnabled ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Video Paused
                    </>
                  ) : secondsRemaining > 0 ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Unlock in {formatCountdown(secondsRemaining)}
                    </>
                  ) : hasRequestedVideo ? (
                    <>
                      <Headphones className="h-3.5 w-3.5 animate-pulse" />
                      Waiting...
                    </>
                  ) : (
                    <>
                      <Video className="h-3.5 w-3.5" />
                      Unlock Video
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Floating Reaction Burst */}
          {floatingReaction && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
              <span className="animate-bounce rounded-full border border-white/20 bg-black/60 px-5 py-3 text-4xl shadow-2xl backdrop-blur-md">
                {floatingReaction}
              </span>
            </div>
          )}
        </div>

        {/* Center Bottom Floating Icebreaker Banner */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/45 px-4 py-2.5 backdrop-blur-md">
          <div className="flex items-center gap-2 text-xs text-slate-200">
            <Flame className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong className="text-violet-300">Icebreaker:</strong>{" "}
              {MATCH_ICEBREAKERS[icebreakerIdx]}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              setIcebreakerIdx((prev) => (prev + 1) % MATCH_ICEBREAKERS.length)
            }
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white"
          >
            <RefreshCw className="h-3 w-3" />
            Next Prompt
          </button>
        </div>

        {/* Partner Info Chips */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
          {partner.major_or_stream && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.03] px-2.5 py-0.5 text-[11px] text-slate-300">
              <GraduationCap className="h-3 w-3 text-violet-300" />
              {partner.major_or_stream}
            </span>
          )}
          {partner.interests.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-indigo-400/20 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200"
            >
              {tag}
            </span>
          ))}
        </div>
      </section>

      {/* Collapsible Live Text Chat Drawer */}
      {isChatOpen && (
        <section className="glass-panel flex flex-col overflow-hidden rounded-3xl">
          <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-violet-300" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Live Match Chat
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setIsChatOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="h-52 space-y-2.5 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="flex h-full items-center justify-center text-center">
                <p className="max-w-xs text-xs text-slate-400">
                  Say hi to {partner.full_name.split(" ")[0]}!
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.senderId === currentUserId;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isMe ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                        isMe
                          ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white"
                          : "border border-white/10 bg-white/[0.06] text-slate-100"
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSubmitChat}
            className="flex items-center gap-2 border-t border-white/[0.08] bg-black/30 p-3"
          >
            <input
              type="text"
              value={draft}
              disabled={Boolean(partnerLeftReason)}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                partnerLeftReason
                  ? "Chat ended"
                  : `Message ${partner.full_name.split(" ")[0]}...`
              }
              maxLength={1000}
              className="flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!draft.trim() || Boolean(partnerLeftReason)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </section>
      )}

      {/* Quick Reactions Popover */}
      {isReactionsOpen && (
        <div className="fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-white/15 bg-[#16142C]/95 px-4 py-2.5 shadow-2xl backdrop-blur-xl">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => handleQuickReaction(emoji)}
              className="rounded-xl p-1.5 text-xl transition hover:scale-125 hover:bg-white/10"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Page 4 Bottom Glass Control Dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
        <div className="glass-dock pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-2 sm:gap-2.5 sm:px-4">
          <button
            type="button"
            onClick={toggleMic}
            disabled={Boolean(partnerLeftReason)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
              isMicMuted
                ? "bg-amber-500/20 text-amber-200"
                : "bg-white/[0.06] text-slate-200 hover:bg-white/[0.1]"
            }`}
          >
            {isMicMuted ? (
              <MicOff className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4 text-emerald-400" />
            )}
            <span className="hidden sm:inline">
              {isMicMuted ? "Unmute" : "Mute"}
            </span>
          </button>

          <button
            type="button"
            onClick={isVideoUnlocked ? toggleCamera : requestVideoUnlock}
            disabled={
              Boolean(partnerLeftReason) ||
              (!isVideoUnlocked && (!videoUnlockEnabled || secondsRemaining > 0))
            }
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
              isVideoUnlocked && !isCameraOff && hasCameraTrack
                ? "bg-violet-500/25 text-white"
                : "bg-white/[0.06] text-slate-200 hover:bg-white/[0.1]"
            }`}
          >
            {isVideoUnlocked && (isCameraOff || !hasCameraTrack) ? (
              <CameraOff className="h-4 w-4" />
            ) : (
              <Camera className="h-4 w-4 text-emerald-300" />
            )}
            <span className="hidden sm:inline">Camera</span>
          </button>

          <button
            type="button"
            onClick={() => setIsChatOpen((prev) => !prev)}
            className={`relative inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              isChatOpen
                ? "bg-indigo-500/25 text-indigo-100"
                : "bg-white/[0.06] text-slate-200 hover:bg-white/[0.1]"
            }`}
          >
            <MessageSquare className="h-4 w-4 text-violet-300" />
            <span className="hidden sm:inline">Text Chat</span>
            {messages.length > 0 && !isChatOpen && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-violet-500 px-1 text-[10px] font-bold text-white">
                {messages.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsReactionsOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              isReactionsOpen
                ? "bg-amber-500/20 text-amber-200"
                : "bg-white/[0.06] text-slate-200 hover:bg-white/[0.1]"
            }`}
          >
            <Smile className="h-4 w-4 text-amber-300" />
            <span className="hidden md:inline">Reactions</span>
          </button>

          <span className="rounded-xl border border-white/[0.08] bg-black/35 px-3 py-2 font-mono text-xs font-semibold text-slate-200">
            {formatCountdown(callSeconds)}
          </span>

          {/* Add Friend / Vault Status */}
          {roomFriendState === "none" && (
            <button
              type="button"
              disabled={Boolean(partnerLeftReason)}
              onClick={onSendFriendRequest}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-glow-emerald transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Friend</span>
            </button>
          )}
          {roomFriendState === "sent" && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-medium text-amber-200">
              <Clock className="h-3.5 w-3.5" />
              Sent
            </span>
          )}
          {roomFriendState === "received" && (
            <button
              type="button"
              onClick={() =>
                onAcceptFriendRequest(
                  incomingFriendshipId
                    ? { friendshipId: incomingFriendshipId }
                    : { requesterId: partner.id }
                )
              }
              className="inline-flex animate-pulse items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-glow-emerald"
            >
              <Check className="h-3.5 w-3.5" />
              Accept
            </button>
          )}
          {roomFriendState === "accepted" && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300">
              <Unlock className="h-3.5 w-3.5" />
              Friends
            </span>
          )}

          <button
            type="button"
            onClick={handleSkip}
            className="uiverse-glow-btn inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-3.5 py-2 text-xs font-bold text-white"
          >
            <SkipForward className="h-3.5 w-3.5" />
            <span>Next Match</span>
          </button>

          <button
            type="button"
            onClick={handleEnd}
            title="End hangout"
            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
          >
            <PhoneOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
