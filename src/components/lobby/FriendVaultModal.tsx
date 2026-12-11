"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import type { Socket } from "socket.io-client";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Globe2,
  ImagePlus,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Send,
  ShieldCheck,
  Video,
  X,
} from "lucide-react";
import { useDirectFriendCall } from "@/hooks/useDirectFriendCall";
import type { DirectCallState } from "@/hooks/useMatchmakingSocket";
import { scanMediaFileForExplicitContent } from "@/lib/nsfw-guard";
import { createClient } from "@/lib/supabase/client";
import type {
  DirectCallPeer,
  DirectCallType,
  FriendshipRecord,
  VaultMediaType,
  VaultMessage,
} from "@/types/database";

interface FriendVaultModalProps {
  friendship: FriendshipRecord | null;
  currentUserId: string;
  isPeerOnline: boolean;
  socket: Socket | null;
  directCall: DirectCallState;
  onClose: () => void;
  onStartDirectCall: (
    friendshipId: string,
    targetUserId: string,
    callType: DirectCallType,
    peer: DirectCallPeer
  ) => void;
  onAcceptDirectCall: (friendshipId: string) => void;
  onRejectDirectCall: (friendshipId: string) => void;
  onEndDirectCall: (friendshipId: string) => void;
  onClearNotice: () => void;
}

const VAULT_BUCKET = "friend-vault-media";

export function FriendVaultModal({
  friendship,
  currentUserId,
  isPeerOnline,
  socket,
  directCall,
  onClose,
  onStartDirectCall,
  onAcceptDirectCall,
  onRejectDirectCall,
  onEndDirectCall,
  onClearNotice,
}: FriendVaultModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [messages, setMessages] = useState<VaultMessage[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [draft, setDraft] = useState("");
  const [isSendingText, setIsSendingText] = useState(false);
  const [mediaStatus, setMediaStatus] = useState<
    "idle" | "scanning" | "uploading"
  >("idle");
  const [vaultError, setVaultError] = useState<string | null>(null);

  const friendshipId = friendship?.id ?? null;
  const isThisFriendshipCall =
    Boolean(friendshipId) && directCall.friendshipId === friendshipId;
  const isCallActive =
    isThisFriendshipCall && directCall.status === "active";

  const {
    localVideoRef,
    remoteVideoRef,
    remoteAudioRef,
    callState,
    isMicMuted,
    isCameraOff,
    hasCameraTrack,
    mediaNotice,
    mediaError,
    toggleMic,
    toggleCamera,
    cleanupCall,
  } = useDirectFriendCall({
    socket,
    friendshipId,
    active: isCallActive,
    isInitiator: directCall.isInitiator,
    callType: directCall.callType,
  });

  const resolveMediaSignedUrl = useCallback(
    async (mediaPath: string) => {
      if (!mediaPath || mediaPath.startsWith("http")) return;
      const { data, error } = await supabase.storage
        .from(VAULT_BUCKET)
        .createSignedUrl(mediaPath, 3600);

      if (!error && data?.signedUrl) {
        setSignedUrls((prev) => ({ ...prev, [mediaPath]: data.signedUrl }));
      }
    },
    [supabase]
  );

  // Load persisted messages and subscribe to Realtime inserts for this friendship
  useEffect(() => {
    if (!friendshipId) {
      setMessages([]);
      setSignedUrls({});
      return;
    }

    let active = true;
    setIsLoadingMessages(true);
    setVaultError(null);

    async function loadMessages() {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("friendship_id", friendshipId)
        .order("created_at", { ascending: true });

      if (!active) return;

      if (error) {
        setVaultError(error.message);
        setIsLoadingMessages(false);
        return;
      }

      const loaded = (data ?? []) as VaultMessage[];
      setMessages(loaded);
      setIsLoadingMessages(false);

      loaded.forEach((msg) => {
        if (msg.media_url) {
          void resolveMediaSignedUrl(msg.media_url);
        }
      });
    }

    void loadMessages();

    const channel = supabase
      .channel(`vault-messages-${friendshipId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `friendship_id=eq.${friendshipId}`,
        },
        (payload) => {
          const inserted = payload.new as VaultMessage;
          setMessages((prev) => {
            if (prev.some((m) => m.id === inserted.id)) return prev;
            return [...prev, inserted];
          });
          if (inserted.media_url) {
            void resolveMediaSignedUrl(inserted.media_url);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [friendshipId, supabase, resolveMediaSignedUrl]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    if (!friendship) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isThisFriendshipCall && directCall.status !== "idle") {
          cleanupCall();
          onEndDirectCall(friendship.id);
        }
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [
    friendship,
    isThisFriendshipCall,
    directCall.status,
    cleanupCall,
    onEndDirectCall,
    onClose,
  ]);

  if (!friendship) return null;

  const peer = friendship.peer;
  const peerAsCallTarget: DirectCallPeer = {
    id: peer.id,
    full_name: peer.full_name,
    username: peer.username,
    account_type: peer.account_type,
    university_name: peer.university_name,
    is_verified: peer.is_verified,
  };

  const handleCloseModal = () => {
    if (isThisFriendshipCall && directCall.status !== "idle") {
      cleanupCall();
      onEndDirectCall(friendship.id);
    }
    onClose();
  };

  const handleSendText = async (event: FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || isSendingText) return;

    setVaultError(null);
    setIsSendingText(true);
    try {
      const { data, error } = await supabase
        .from("messages")
        .insert({
          friendship_id: friendship.id,
          sender_id: currentUserId,
          content,
          media_url: null,
          media_type: null,
        })
        .select("*")
        .single();

      if (error) {
        setVaultError(error.message);
        return;
      }

      if (data) {
        const created = data as VaultMessage;
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created]
        );
      }
      setDraft("");
    } catch {
      setVaultError("Failed to send message.");
    } finally {
      setIsSendingText(false);
    }
  };

  const handleFilePick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setVaultError(null);
    setMediaStatus("scanning");

    try {
      const scanResult = await scanMediaFileForExplicitContent(file);

      if (!scanResult.safe) {
        setVaultError(
          scanResult.reason ??
            "Blocked by non-sensitive media policy. Please choose appropriate media."
        );
        setMediaStatus("idle");
        return;
      }

      setMediaStatus("uploading");

      const mediaType: VaultMediaType = file.type.startsWith("video/")
        ? "VIDEO"
        : "IMAGE";
      const ext =
        file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ||
        (mediaType === "VIDEO" ? "mp4" : "jpg");
      const storagePath = `${friendship.id}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(VAULT_BUCKET)
        .upload(storagePath, file, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        setVaultError(uploadError.message);
        setMediaStatus("idle");
        return;
      }

      const caption = draft.trim() || null;

      const { data: insertedMsg, error: msgError } = await supabase
        .from("messages")
        .insert({
          friendship_id: friendship.id,
          sender_id: currentUserId,
          content: caption,
          media_url: storagePath,
          media_type: mediaType,
        })
        .select("*")
        .single();

      if (msgError) {
        setVaultError(msgError.message);
        setMediaStatus("idle");
        return;
      }

      if (insertedMsg) {
        const created = insertedMsg as VaultMessage;
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created]
        );
        void resolveMediaSignedUrl(storagePath);
      }

      if (caption) setDraft("");
    } catch (err) {
      setVaultError(
        err instanceof Error
          ? err.message
          : "Could not scan or upload the selected file."
      );
    } finally {
      setMediaStatus("idle");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="friend-vault-title"
    >
      <div className="flex h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-800 bg-surface shadow-2xl sm:h-[85vh] sm:max-w-2xl sm:rounded-3xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-canvas/80 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  isPeerOnline ? "bg-emerald-400" : "bg-slate-600"
                }`}
              />
              <h2
                id="friend-vault-title"
                className="truncate text-base font-bold text-white"
              >
                {peer.full_name}
              </h2>
              {peer.is_verified &&
              peer.account_type !== "OPEN_GUEST" &&
              peer.university_name ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  {peer.university_name}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                  <Globe2 className="h-3 w-3" />
                  Open Lounge
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              @{peer.username} &middot;{" "}
              {isPeerOnline ? "Online now" : "Offline"} &middot; Friend Vault
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(!isThisFriendshipCall || directCall.status === "idle") && (
              <>
                <button
                  type="button"
                  disabled={!isPeerOnline}
                  onClick={() =>
                    onStartDirectCall(
                      friendship.id,
                      peer.id,
                      "AUDIO",
                      peerAsCallTarget
                    )
                  }
                  title={
                    isPeerOnline
                      ? "Start Audio Call"
                      : "Friend must be online to call"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-elevated px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Phone className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Start Call</span>
                </button>

                <button
                  type="button"
                  disabled={!isPeerOnline}
                  onClick={() =>
                    onStartDirectCall(
                      friendship.id,
                      peer.id,
                      "VIDEO",
                      peerAsCallTarget
                    )
                  }
                  title={
                    isPeerOnline
                      ? "Start Video Call"
                      : "Friend must be online to video call"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Video</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleCloseModal}
              className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              aria-label="Close Friend Vault"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </header>

        {/* Direct Call Overlay / Panel */}
        {directCall.notice && (
          <div className="flex items-center justify-between border-b border-slate-800 bg-indigo-500/10 px-5 py-2.5 text-xs text-indigo-200">
            <span>{directCall.notice}</span>
            <button
              type="button"
              onClick={onClearNotice}
              className="text-slate-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {isThisFriendshipCall && directCall.status === "outgoing_ringing" && (
          <div className="flex items-center justify-between border-b border-slate-800 bg-indigo-500/10 px-5 py-3">
            <div className="flex items-center gap-2.5 text-xs font-medium text-indigo-200">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              <span>
                Calling {peer.full_name} ({directCall.callType.toLowerCase()})...
              </span>
            </div>
            <button
              type="button"
              onClick={() => onEndDirectCall(friendship.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              Cancel
            </button>
          </div>
        )}

        {isThisFriendshipCall && directCall.status === "incoming_ringing" && (
          <div className="flex items-center justify-between border-b border-emerald-500/30 bg-emerald-500/10 px-5 py-3">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-emerald-200">
              <PhoneIncoming className="h-4 w-4 animate-bounce text-emerald-400" />
              <span>
                Incoming {directCall.callType.toLowerCase()} call from{" "}
                {peer.full_name}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onAcceptDirectCall(friendship.id)}
                className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => onRejectDirectCall(friendship.id)}
                className="rounded-xl border border-slate-700 bg-canvas px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {isCallActive && (
          <div className="border-b border-slate-800 bg-canvas/90 p-4">
            <audio
              ref={remoteAudioRef}
              autoPlay
              playsInline
              muted={directCall.callType === "VIDEO"}
              className="hidden"
            />

            {directCall.callType === "VIDEO" ? (
              <div className="relative mb-3 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="aspect-video max-h-56 w-full object-cover"
                />
                <div className="absolute bottom-2.5 right-2.5 w-24 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-lg">
                  {hasCameraTrack && !isCameraOff ? (
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="aspect-video w-full scale-x-[-1] object-cover"
                    />
                  ) : (
                    <div className="flex aspect-video items-center justify-center text-[10px] text-slate-400">
                      Cam Off
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mb-3 flex items-center justify-between rounded-2xl border border-slate-800 bg-surface px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
                  <span className="text-xs font-semibold text-white">
                    Direct Voice Call &middot;{" "}
                    {callState === "connected"
                      ? "Connected"
                      : "Connecting P2P..."}
                  </span>
                </div>
              </div>
            )}

            {(mediaNotice || mediaError) && (
              <p className="mb-2 text-xs text-amber-300">
                {mediaError || mediaNotice}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    isMicMuted
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                      : "border-slate-700 bg-surface text-slate-200"
                  }`}
                >
                  {isMicMuted ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" />
                      Unmute
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5 text-emerald-400" />
                      Mute
                    </>
                  )}
                </button>

                {directCall.callType === "VIDEO" && (
                  <button
                    type="button"
                    disabled={!hasCameraTrack}
                    onClick={toggleCamera}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface px-3 py-1.5 text-xs font-semibold text-slate-200 disabled:opacity-50"
                  >
                    {isCameraOff || !hasCameraTrack ? (
                      <>
                        <CameraOff className="h-3.5 w-3.5" />
                        Cam Off
                      </>
                    ) : (
                      <>
                        <Camera className="h-3.5 w-3.5 text-emerald-400" />
                        Cam On
                      </>
                    )}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  cleanupCall();
                  onEndDirectCall(friendship.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                Hang Up
              </button>
            </div>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          <div className="mx-auto mb-2 flex max-w-md items-center justify-center gap-1.5 rounded-full border border-slate-800 bg-canvas/70 px-3 py-1 text-[11px] text-slate-400">
            <Lock className="h-3 w-3 text-emerald-400" />
            <span>
              Private Friend Vault &bull; Media scanned locally via NSFW.js
            </span>
          </div>

          {isLoadingMessages ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-center">
              <p className="max-w-xs text-xs leading-relaxed text-slate-500">
                Your Friend Vault with {peer.full_name} is ready. Send a
                message, share study notes or safe media, or start a direct call.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = msg.sender_id === currentUserId;
              const resolvedUrl = msg.media_url
                ? msg.media_url.startsWith("http")
                  ? msg.media_url
                  : signedUrls[msg.media_url]
                : null;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isMe ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[82%] space-y-2 rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      isMe
                        ? "bg-indigo-500 text-white"
                        : "border border-slate-800 bg-canvas text-slate-200"
                    }`}
                  >
                    {msg.media_url && msg.media_type === "IMAGE" && (
                      <div className="overflow-hidden rounded-xl bg-slate-950/60">
                        {resolvedUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={resolvedUrl}
                            alt="Shared vault media"
                            className="max-h-64 w-full rounded-xl object-contain"
                          />
                        ) : (
                          <div className="flex h-28 w-44 items-center justify-center text-[11px] text-slate-400">
                            Loading image...
                          </div>
                        )}
                      </div>
                    )}

                    {msg.media_url && msg.media_type === "VIDEO" && (
                      <div className="overflow-hidden rounded-xl bg-slate-950/60">
                        {resolvedUrl ? (
                          <video
                            src={resolvedUrl}
                            controls
                            playsInline
                            className="max-h-64 w-full rounded-xl"
                          />
                        ) : (
                          <div className="flex h-28 w-44 items-center justify-center text-[11px] text-slate-400">
                            Loading video...
                          </div>
                        )}
                      </div>
                    )}

                    {msg.content && <p>{msg.content}</p>}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Scanning / Policy Error Banner */}
        {mediaStatus !== "idle" && (
          <div className="flex items-center gap-2 border-t border-slate-800 bg-indigo-500/10 px-5 py-2 text-xs font-medium text-indigo-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
            <span>
              {mediaStatus === "scanning"
                ? "Scanning media locally for safety (NSFW.js)..."
                : "Uploading approved media to Friend Vault..."}
            </span>
          </div>
        )}

        {vaultError && (
          <div className="flex items-start gap-2 border-t border-rose-500/30 bg-rose-500/10 px-5 py-2.5 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span className="flex-1">{vaultError}</span>
            <button
              type="button"
              onClick={() => setVaultError(null)}
              className="text-rose-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSendText}
          className="flex items-center gap-2 border-t border-slate-800 bg-canvas/85 p-3.5"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFilePick}
            className="sr-only"
          />

          <button
            type="button"
            disabled={mediaStatus !== "idle"}
            onClick={() => fileInputRef.current?.click()}
            title="Share non-sensitive image or short video"
            className="inline-flex items-center justify-center rounded-xl border border-slate-800 bg-surface p-2.5 text-slate-300 transition hover:border-indigo-500/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ImagePlus className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Message ${peer.full_name.split(" ")[0]}...`}
            maxLength={2000}
            className="flex-1 rounded-xl border border-slate-800 bg-surface px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />

          <button
            type="submit"
            disabled={!draft.trim() || isSendingText}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSendingText ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
