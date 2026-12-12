"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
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
  MessageSquareText,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  SkipForward,
  Smile,
  Sparkles,
  Unlock,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { useBlindVibeCall } from "@/hooks/useBlindVibeCall";
import type {
  PartnerLeftReason,
  RoomFriendState,
} from "@/hooks/useMatchmakingSocket";
import { createClient } from "@/lib/supabase/client";
import type {
  GroupChatSummary,
  MatchFoundPayload,
  RoomChatMessage,
} from "@/types/database";

interface LiveHangoutRoomProps {
  socket: Socket | null;
  currentUserId: string;
  room: MatchFoundPayload;
  messages: RoomChatMessage[];
  partnerLeftReason: PartnerLeftReason;
  roomFriendState: RoomFriendState;
  incomingFriendshipId: string | null;
  videoUnlockEnabled: boolean;
  groupChats?: GroupChatSummary[];
  onGroupChatJoined?: (group: GroupChatSummary) => void;
  onGroupChatCreated?: (group: GroupChatSummary) => void;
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

const INVITE_PATTERN = /\[\[GROUP_INVITE:([A-Z0-9]+):([^\]]+)\]\]/;

function parseGroupInviteMessage(
  text: string
): { code: string; groupName: string } | null {
  const match = text.match(INVITE_PATTERN);
  if (!match) return null;
  return { code: match[1], groupName: match[2] };
}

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
  groupChats = [],
  onGroupChatJoined,
  onGroupChatCreated,
  onSendMessage,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onSkipMatch,
  onEndSession,
}: LiveHangoutRoomProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const isTextOnly = room.modality === "text";

  const [draft, setDraft] = useState("");
  const [isChatOpen, setIsChatOpen] = useState(isTextOnly);
  const [isReactionsOpen, setIsReactionsOpen] = useState(false);
  const [floatingReaction, setFloatingReaction] = useState<string | null>(null);
  const [icebreakerIdx, setIcebreakerIdx] = useState(0);
  const [callSeconds, setCallSeconds] = useState(0);

  // Invite to Group Chat modal state
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [quickGroupName, setQuickGroupName] = useState("");
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [joiningInviteCode, setJoiningInviteCode] = useState<string | null>(
    null
  );
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  // Report modal state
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
    enabled: !isTextOnly,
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
    if (!isTextOnly) cleanupCall();
    onSkipMatch();
  };

  const handleEnd = () => {
    if (!isTextOnly) cleanupCall();
    onEndSession();
  };

  const handleShareGroupInvite = (group: GroupChatSummary) => {
    if (partnerLeftReason) return;
    onSendMessage(`[[GROUP_INVITE:${group.invite_code}:${group.name}]]`);
    setIsInviteModalOpen(false);
    setInviteNotice(`Sent invite for "${group.name}" into the chat.`);
    setTimeout(() => setInviteNotice(null), 2600);
  };

  const handleQuickCreateAndShareGroup = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickGroupName.trim();
    if (trimmed.length < 2) return;

    setIsCreatingGroup(true);
    try {
      const res = await fetch("/api/group-chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, friendIds: [] }),
      });
      const data = (await res.json()) as { groupChat?: GroupChatSummary };
      if (res.ok && data.groupChat) {
        onGroupChatCreated?.(data.groupChat);
        setQuickGroupName("");
        handleShareGroupInvite(data.groupChat);
      }
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const handleJoinFromInviteMessage = async (code: string) => {
    setJoiningInviteCode(code);
    try {
      const res = await fetch("/api/group-chats/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: code }),
      });
      const data = (await res.json()) as { groupChat?: GroupChatSummary };
      if (res.ok && data.groupChat) {
        onGroupChatJoined?.(data.groupChat);
        setInviteNotice(`Joined "${data.groupChat.name}"! Open Chat anytime.`);
        setTimeout(() => setInviteNotice(null), 3200);
      }
    } finally {
      setJoiningInviteCode(null);
    }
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
      if (!isTextOnly) cleanupCall();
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
    <div className="flex flex-col gap-4">
      {/* Hidden audio element only mounted in Audio/Video modality */}
      {!isTextOnly && (
        <audio
          ref={remoteAudioRef}
          autoPlay
          playsInline
          muted={isVideoUnlocked}
          className="hidden"
        />
      )}

      {/* Connected Match Header */}
      <section className="glass-panel rounded-2xl border border-white/[0.07] px-5 py-3.5">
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
            {isTextOnly && (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200">
                <MessageSquareText className="h-3 w-3" />
                Text-Only (No Mic/Cam)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {partner.vibe_intent && (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
                <Sparkles className="h-3 w-3" />
                {partner.vibe_intent}
              </span>
            )}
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

      {inviteNotice && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
          {inviteNotice}
        </div>
      )}

      {/* Media Notices / Errors (Audio mode only) */}
      {!isTextOnly && mediaError && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-200">
          {mediaError}
        </div>
      )}
      {!isTextOnly && mediaNotice && !mediaError && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {mediaNotice}
        </div>
      )}

      {/* Stage: Text-Only Chat View OR 50/50 Audio/Video Stage */}
      {isTextOnly ? (
        <section className="glass-panel-strong relative flex min-h-[470px] flex-col overflow-hidden rounded-3xl border border-white/[0.07]">
          {/* Floating Icebreaker Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-black/30 px-5 py-3">
            <div className="flex items-center gap-2 text-xs text-slate-200">
              <Flame className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong className="text-violet-300">Icebreaker:</strong>{" "}
                {MATCH_ICEBREAKERS[icebreakerIdx]}
              </span>
            </div>
            <div className="flex items-center gap-3">
              {partner.interests.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="hidden rounded-full border border-indigo-400/20 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-200 sm:inline-flex"
                >
                  {tag}
                </span>
              ))}
              <button
                type="button"
                onClick={() =>
                  setIcebreakerIdx(
                    (prev) => (prev + 1) % MATCH_ICEBREAKERS.length
                  )
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white"
              >
                <RefreshCw className="h-3 w-3" />
                Shuffle
              </button>
            </div>
          </div>

          {/* Full-Height Text Message Stream */}
          <div className="relative flex-1 space-y-3 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/25 bg-indigo-500/10 text-indigo-300">
                  <MessageSquareText className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-white">
                  Text-Only Hangout with {partner.full_name.split(" ")[0]}
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-400">
                  Zero camera or mic required. Break the ice above or invite
                  them to a Group Chat when you click.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.senderId === currentUserId;
                const parsedInvite = parseGroupInviteMessage(msg.text);

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isMe ? "items-end" : "items-start"
                    }`}
                  >
                    {parsedInvite ? (
                      <div className="max-w-xs rounded-2xl border border-violet-400/35 bg-violet-500/15 p-3.5 text-xs">
                        <div className="flex items-center gap-2 font-bold text-white">
                          <Users className="h-4 w-4 text-violet-300" />
                          <span>{parsedInvite.groupName}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-300">
                          Group Chat Invite &bull; Code:{" "}
                          <span className="font-mono font-semibold text-white">
                            {parsedInvite.code}
                          </span>
                        </p>
                        {!isMe ? (
                          <button
                            type="button"
                            disabled={joiningInviteCode === parsedInvite.code}
                            onClick={() =>
                              void handleJoinFromInviteMessage(
                                parsedInvite.code
                              )
                            }
                            className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                          >
                            {joiningInviteCode === parsedInvite.code
                              ? "Joining..."
                              : "Join Group Chat"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => router.push("/chat")}
                            className="mt-2 text-[11px] font-semibold text-violet-200 underline"
                          >
                            Open in Chat
                          </button>
                        )}
                      </div>
                    ) : (
                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                          isMe
                            ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white"
                            : "border border-white/10 bg-white/[0.06] text-slate-100"
                        }`}
                      >
                        {msg.text}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />

            {floatingReaction && (
              <div className="pointer-events-none sticky inset-x-0 bottom-4 flex justify-center">
                <span className="animate-bounce rounded-full border border-white/20 bg-black/70 px-5 py-2.5 text-3xl shadow-2xl backdrop-blur-md">
                  {floatingReaction}
                </span>
              </div>
            )}
          </div>

          {/* Text Composer */}
          <form
            onSubmit={handleSubmitChat}
            className="flex items-center gap-2 border-t border-white/[0.08] bg-black/35 p-3.5"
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
              className="flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!draft.trim() || Boolean(partnerLeftReason)}
              className="uiverse-glow-btn inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </section>
      ) : (
        /* Split-Screen 50/50 Video / Blind-Vibe Stage (Audio-first Mode) */
        <section className="glass-panel-strong relative overflow-hidden rounded-3xl border border-white/[0.07] p-4 sm:p-5">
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

          <div className="relative grid grid-cols-1 gap-4 md:grid-cols-2">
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

            {floatingReaction && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
                <span className="animate-bounce rounded-full border border-white/20 bg-black/60 px-5 py-3 text-4xl shadow-2xl backdrop-blur-md">
                  {floatingReaction}
                </span>
              </div>
            )}
          </div>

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
                setIcebreakerIdx(
                  (prev) => (prev + 1) % MATCH_ICEBREAKERS.length
                )
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white"
            >
              <RefreshCw className="h-3 w-3" />
              Next Prompt
            </button>
          </div>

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
      )}

      {/* Collapsible Live Text Chat Drawer (Audio Mode) */}
      {!isTextOnly && isChatOpen && (
        <section className="glass-panel flex flex-col overflow-hidden rounded-3xl border border-white/[0.07]">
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
                const parsedInvite = parseGroupInviteMessage(msg.text);
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isMe ? "items-end" : "items-start"
                    }`}
                  >
                    {parsedInvite ? (
                      <div className="max-w-xs rounded-2xl border border-violet-400/35 bg-violet-500/15 p-3 text-xs">
                        <p className="font-bold text-white">
                          {parsedInvite.groupName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-300">
                          Invite code:{" "}
                          <span className="font-mono">{parsedInvite.code}</span>
                        </p>
                        {!isMe && (
                          <button
                            type="button"
                            disabled={joiningInviteCode === parsedInvite.code}
                            onClick={() =>
                              void handleJoinFromInviteMessage(
                                parsedInvite.code
                              )
                            }
                            className="mt-2 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                          >
                            Join Group Chat
                          </button>
                        )}
                      </div>
                    ) : (
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                          isMe
                            ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white"
                            : "border border-white/10 bg-white/[0.06] text-slate-100"
                        }`}
                      >
                        {msg.text}
                      </div>
                    )}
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
        <div className="flex justify-center">
          <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-[#16142C]/95 px-4 py-2 shadow-2xl backdrop-blur-xl">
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
        </div>
      )}

      {/* Bottom Glass Control Dock placed cleanly in flow */}
      <div className="mt-1 flex justify-center pb-2">
        <div className="glass-dock flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/[0.08] px-3.5 py-2 sm:gap-2.5">
          {!isTextOnly && (
            <>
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
                  (!isVideoUnlocked &&
                    (!videoUnlockEnabled || secondsRemaining > 0))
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
            </>
          )}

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

          {/* Invite to Group Chat */}
          <button
            type="button"
            disabled={Boolean(partnerLeftReason)}
            onClick={() => setIsInviteModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-100 transition hover:bg-indigo-500/25 disabled:opacity-50"
          >
            <Users className="h-3.5 w-3.5 text-indigo-300" />
            <span className="hidden sm:inline">Invite to Group Chat</span>
          </button>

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
            <span className="hidden sm:inline">End</span>
          </button>
        </div>
      </div>

      {/* Invite Match Partner to Group Chat Modal */}
      {isInviteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Invite to Group Chat"
        >
          <div className="glass-panel-strong w-full max-w-md rounded-3xl border border-white/[0.08] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Invite {partner.full_name.split(" ")[0]} to a Group Chat
                </h2>
                <p className="text-[11px] text-slate-400">
                  Sends a one-click join card right into this match chat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {groupChats.length > 0 && (
              <div className="mb-4 max-h-48 space-y-2 overflow-y-auto pr-1">
                {groupChats.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => handleShareGroupInvite(group)}
                    className="flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-left transition hover:border-violet-400/40 hover:bg-white/[0.06]"
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">
                        {group.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {group.member_count} members &middot; Code:{" "}
                        <span className="font-mono">{group.invite_code}</span>
                      </p>
                    </div>
                    <span className="rounded-lg bg-violet-500/20 px-2.5 py-1 text-[11px] font-semibold text-violet-200">
                      Send Invite
                    </span>
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={handleQuickCreateAndShareGroup}
              className="space-y-2.5 border-t border-white/[0.08] pt-3"
            >
              <label className="block text-[11px] font-semibold text-slate-300">
                Or spin up a new Group Chat &amp; send invite
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={quickGroupName}
                  onChange={(e) => setQuickGroupName(e.target.value)}
                  placeholder="New group name..."
                  maxLength={60}
                  className="flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={quickGroupName.trim().length < 2 || isCreatingGroup}
                  className="uiverse-glow-btn inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {isCreatingGroup ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Create &amp; Send
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
