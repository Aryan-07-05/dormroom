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
  Send,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Unlock,
  UserPlus,
  Video,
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
    ? "bg-indigo-400"
    : "bg-emerald-400";

  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-800/90 bg-canvas/80 px-4 py-3">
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
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSubmitChat = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || partnerLeftReason) return;
    onSendMessage(draft);
    setDraft("");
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

  return (
    <div className="space-y-4">
      {/* Hidden audio element ensures remote voice plays continuously in Blind-Vibe mode */}
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        muted={isVideoUnlocked}
        className="hidden"
      />

      {/* Partner Header & Verified College Card */}
      <section className="rounded-3xl border border-slate-800 bg-surface/95 p-5 shadow-xl backdrop-blur">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {partner.is_verified && partner.account_type !== "OPEN_GUEST" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified &bull; {partner.university_name}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
                  <Globe2 className="h-3.5 w-3.5" />
                  Open Lounge &bull; Everyone
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
                <Sparkles className="h-3 w-3" />
                {partner.vibe_intent}
              </span>
            </div>

            <div>
              <div className="flex items-baseline gap-2">
                <h1 className="text-xl font-bold text-white">
                  {partner.full_name}
                </h1>
                <span className="text-xs text-slate-400">
                  @{partner.username}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                {partner.major_or_stream && (
                  <span className="inline-flex items-center gap-1">
                    <GraduationCap className="h-3.5 w-3.5 text-indigo-400" />
                    {partner.major_or_stream}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                  {partner.city}
                </span>
              </div>
            </div>
          </div>

          {/* Friend Request / Vault & Report Actions */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {roomFriendState === "none" && (
              <button
                type="button"
                disabled={Boolean(partnerLeftReason)}
                onClick={onSendFriendRequest}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Send Friend Request
              </button>
            )}

            {roomFriendState === "sent" && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-canvas px-3.5 py-2 text-xs font-medium text-slate-300">
                <Clock className="h-3.5 w-3.5 text-amber-300" />
                Request Sent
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
                className="inline-flex animate-pulse items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-glow-emerald transition hover:bg-emerald-400"
              >
                <Check className="h-3.5 w-3.5" />
                Accept Request
              </button>
            )}

            {roomFriendState === "accepted" && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300">
                <Unlock className="h-3.5 w-3.5" />
                Friend Vault Unlocked
              </span>
            )}

            <button
              type="button"
              onClick={() => setIsReportOpen((prev) => !prev)}
              title="Report user"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-canvas px-3 py-2 text-xs font-medium text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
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
            className="mt-4 space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4"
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
                      : "border-slate-800 bg-canvas text-slate-400 hover:border-slate-700"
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
                className="rounded-xl border border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingReport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-60"
              >
                {isSubmittingReport && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Submit Report &amp; Skip
              </button>
            </div>
          </form>
        )}

        {partner.interests.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-800/80 pt-3">
            {partner.interests.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-slate-700/80 bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-slate-300"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Partner Left Notification Banner */}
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
              className="rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
            >
              Find Next Match
            </button>
            <button
              type="button"
              onClick={handleEnd}
              className="rounded-xl border border-slate-700 bg-canvas px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
            >
              Back to Lobby
            </button>
          </div>
        </div>
      )}

      {/* Media Permission Notices / Errors */}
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

      {/* 60-Second Blind-Vibe P2P Audio / Video Stage */}
      <section className="rounded-3xl border border-slate-800 bg-gradient-to-b from-surface-elevated/90 to-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                callState === "connected"
                  ? "bg-emerald-400"
                  : callState === "failed"
                  ? "bg-rose-400"
                  : "animate-pulse bg-indigo-400"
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
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 font-mono text-xs font-semibold text-indigo-300">
              <Clock className="h-3.5 w-3.5" />
              {secondsRemaining > 0
                ? `Blind Vibe ${formatCountdown(secondsRemaining)}`
                : "Video Unlock Ready"}
            </span>
          )}
        </div>

        {!isVideoUnlocked ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <AudioWaveform
                label="You"
                level={localAudioLevel}
                muted={isMicMuted}
                accent="indigo"
              />
              <AudioWaveform
                label={partner.full_name.split(" ")[0]}
                level={remoteAudioLevel}
                muted={Boolean(partnerLeftReason)}
                accent="emerald"
              />
            </div>

            {partnerWantsVideo && !hasRequestedVideo && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-center text-xs font-medium text-emerald-300">
                {partner.full_name.split(" ")[0]} clicked Unlock Video!
              </div>
            )}
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="aspect-video w-full bg-slate-950 object-cover"
            />
            <div className="absolute bottom-3 right-3 w-28 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-lg sm:w-36">
              {hasCameraTrack && !isCameraOff ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="aspect-video w-full scale-x-[-1] object-cover"
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center text-[10px] text-slate-400">
                  Cam Off
                </div>
              )}
            </div>
          </div>
        )}

        {/* Call Media & Unlock Controls */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleMic}
              disabled={Boolean(partnerLeftReason)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                isMicMuted
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                  : "border-slate-700 bg-canvas text-slate-200 hover:bg-slate-800"
              }`}
            >
              {isMicMuted ? (
                <>
                  <MicOff className="h-4 w-4" />
                  Unmute Mic
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4 text-emerald-400" />
                  Mute Mic
                </>
              )}
            </button>

            {isVideoUnlocked && (
              <button
                type="button"
                onClick={toggleCamera}
                disabled={Boolean(partnerLeftReason)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  isCameraOff || !hasCameraTrack
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                    : "border-slate-700 bg-canvas text-slate-200 hover:bg-slate-800"
                }`}
              >
                {isCameraOff || !hasCameraTrack ? (
                  <>
                    <CameraOff className="h-4 w-4" />
                    Camera Off
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4 text-emerald-400" />
                    Camera On
                  </>
                )}
              </button>
            )}
          </div>

          {!isVideoUnlocked && (
            <button
              type="button"
              disabled={
                !videoUnlockEnabled ||
                secondsRemaining > 0 ||
                hasRequestedVideo ||
                Boolean(partnerLeftReason)
              }
              onClick={requestVideoUnlock}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                !videoUnlockEnabled || secondsRemaining > 0
                  ? "cursor-not-allowed border border-slate-800 bg-canvas text-slate-500"
                  : hasRequestedVideo
                  ? "border border-indigo-500/35 bg-indigo-500/15 text-indigo-200"
                  : "bg-emerald-500 text-slate-950 shadow-glow-emerald hover:bg-emerald-400"
              }`}
            >
              {!videoUnlockEnabled ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Video Paused by Admin
                </>
              ) : secondsRemaining > 0 ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Unlock Video ({formatCountdown(secondsRemaining)})
                </>
              ) : hasRequestedVideo ? (
                <>
                  <Headphones className="h-3.5 w-3.5 animate-pulse" />
                  Waiting for Partner...
                </>
              ) : (
                <>
                  <Video className="h-3.5 w-3.5" />
                  Unlock Video
                </>
              )}
            </button>
          )}
        </div>
      </section>

      {/* Live Text Chat Box */}
      <section className="flex flex-col overflow-hidden rounded-3xl border border-slate-800 bg-surface/95">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-indigo-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Live Room Chat
            </h2>
          </div>
          <span className="text-[11px] text-slate-500">
            Ephemeral session chat
          </span>
        </div>

        <div className="h-56 space-y-2.5 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-center">
              <p className="max-w-xs text-xs text-slate-500">
                Say hi to {partner.full_name.split(" ")[0]}! Ask about their
                campus, classes, or shared interests.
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
                        ? "bg-indigo-500 text-white"
                        : "border border-slate-800 bg-canvas text-slate-200"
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
          className="flex items-center gap-2 border-t border-slate-800/80 bg-canvas/70 p-3"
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
            className="flex-1 rounded-xl border border-slate-800 bg-surface px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!draft.trim() || Boolean(partnerLeftReason)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </section>

      {/* Bottom Match Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleSkip}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white shadow-glow transition hover:bg-indigo-400 sm:flex-initial"
        >
          <SkipForward className="h-4 w-4" />
          Next Match (Skip)
        </button>

        <button
          type="button"
          onClick={handleEnd}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-5 py-3 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/20"
        >
          <PhoneOff className="h-4 w-4" />
          End
        </button>
      </div>
    </div>
  );
}
