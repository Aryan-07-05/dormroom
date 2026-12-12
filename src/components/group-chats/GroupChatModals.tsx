"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Link2,
  Loader2,
  Plus,
  Users,
  X,
} from "lucide-react";
import type { FriendshipRecord, GroupChatSummary } from "@/types/database";

interface CreateGroupChatModalProps {
  isOpen: boolean;
  acceptedFriends: FriendshipRecord[];
  onClose: () => void;
  onCreated: (groupChat: GroupChatSummary) => void;
}

export function CreateGroupChatModal({
  isOpen,
  acceptedFriends,
  onClose,
  onCreated,
}: CreateGroupChatModalProps) {
  const [name, setName] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdGroup, setCreatedGroup] = useState<GroupChatSummary | null>(
    null
  );
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);

  if (!isOpen) return null;

  const toggleFriend = (id: string) => {
    setSelectedFriendIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const resetAndClose = () => {
    setName("");
    setSelectedFriendIds([]);
    setError(null);
    setCreatedGroup(null);
    setCopiedType(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Group chat name must be at least 2 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/group-chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          friendIds: selectedFriendIds,
        }),
      });

      const payload = (await res.json()) as {
        groupChat?: GroupChatSummary;
        error?: string;
      };

      if (!res.ok || !payload.groupChat) {
        setError(payload.error || "Failed to create group chat.");
        setIsSubmitting(false);
        return;
      }

      setCreatedGroup(payload.groupChat);
      onCreated(payload.groupChat);
    } catch {
      setError("Network error while creating group chat.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = async (type: "code" | "link") => {
    if (!createdGroup) return;
    const text =
      type === "code"
        ? createdGroup.invite_code
        : `${window.location.origin}/chat?invite=${createdGroup.invite_code}`;

    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Create Group Chat"
    >
      <div className="glass-panel-strong w-full max-w-md rounded-3xl border border-white/[0.08] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/30 bg-violet-500/15 text-violet-300">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Create Group Chat
              </h2>
              <p className="text-[11px] text-slate-400">
                Invite friends &amp; share a quick join code
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdGroup ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <p className="text-xs font-semibold text-emerald-300">
                Group chat &ldquo;{createdGroup.name}&rdquo; is ready!
              </p>
              <p className="mt-1 text-[11px] text-slate-300">
                Share this invite code or link with friends so they can jump
                right in.
              </p>

              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2">
                <span className="font-mono text-sm font-bold tracking-wider text-white">
                  {createdGroup.invite_code}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy("code")}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                >
                  {copiedType === "code" ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedType === "code" ? "Copied" : "Copy Code"}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy("link")}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <Link2 className="h-3.5 w-3.5 text-violet-300" />
                {copiedType === "link" ? "Invite Link Copied!" : "Copy Invite Link"}
              </button>
              <button
                type="button"
                onClick={resetAndClose}
                className="uiverse-glow-btn rounded-xl px-4 py-2.5 text-xs font-bold text-white"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Group Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. West Hall Late-Night Crew"
                maxLength={60}
                className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">
                  Add Accepted Friends (optional)
                </span>
                <span className="text-[11px] text-slate-400">
                  {selectedFriendIds.length} selected
                </span>
              </div>

              {acceptedFriends.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-3 text-[11px] text-slate-400">
                  No accepted friends yet — you can still create the group and
                  share the invite code in matches.
                </div>
              ) : (
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                  {acceptedFriends.map((friend) => {
                    const checked = selectedFriendIds.includes(friend.peer.id);
                    return (
                      <button
                        key={friend.id}
                        type="button"
                        onClick={() => toggleFriend(friend.peer.id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                          checked
                            ? "border-violet-400/50 bg-violet-500/15 text-white"
                            : "border-white/[0.07] bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500/30 text-[10px] font-bold text-white">
                            {friend.peer.full_name.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="truncate font-medium">
                            {friend.peer.full_name}
                          </span>
                        </div>
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            checked
                              ? "border-violet-400 bg-violet-500 text-white"
                              : "border-white/20"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {error && <p className="text-xs text-rose-300">{error}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="uiverse-glow-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {isSubmitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Create Group Chat
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

interface JoinGroupChatModalProps {
  isOpen: boolean;
  initialInviteCode?: string;
  onClose: () => void;
  onJoined: (groupChat: GroupChatSummary) => void;
}

export function JoinGroupChatModal({
  isOpen,
  initialInviteCode = "",
  onClose,
  onJoined,
}: JoinGroupChatModalProps) {
  const [inviteInput, setInviteInput] = useState(initialInviteCode);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!inviteInput.trim()) {
      setError("Paste an invite code or group chat link.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/group-chats/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: inviteInput.trim() }),
      });

      const payload = (await res.json()) as {
        groupChat?: GroupChatSummary;
        error?: string;
      };

      if (!res.ok || !payload.groupChat) {
        setError(payload.error || "Could not join group chat.");
        setIsSubmitting(false);
        return;
      }

      onJoined(payload.groupChat);
      setInviteInput("");
      onClose();
    } catch {
      setError("Network error while joining group chat.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Join Group Chat"
    >
      <div className="glass-panel-strong w-full max-w-md rounded-3xl border border-white/[0.08] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-300">
              <ArrowRight className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Join Group Chat</h2>
              <p className="text-[11px] text-slate-400">
                Enter a short invite code or paste an invite URL
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Invite Code or Link
            </label>
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="e.g. K7M9P2QW or https://.../chat?invite=K7M9P2QW"
              className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-rose-300">{error}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="uiverse-glow-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowRight className="h-3.5 w-3.5" />
              )}
              Join Group Chat
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
