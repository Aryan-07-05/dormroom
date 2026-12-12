"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Copy,
  Loader2,
  LogIn,
  MessageSquare,
  Plus,
  Users,
  X,
} from "lucide-react";
import type { FriendshipRecord, GroupChatSummary } from "@/types/database";

interface FriendsDrawerProps {
  currentUserId: string;
  friendships: FriendshipRecord[];
  groupChats: GroupChatSummary[];
  onlineUserIds: string[];
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onRespondToRequest: (
    friendshipId: string,
    decision: "ACCEPTED" | "DECLINED"
  ) => Promise<void>;
  onOpenFriendVault: (friendship: FriendshipRecord) => void;
  onOpenCreateGroupChat: () => void;
  onOpenJoinGroupChat: () => void;
}

export function FriendsDrawer({
  currentUserId,
  friendships,
  groupChats,
  onlineUserIds,
  isOpenMobile,
  onCloseMobile,
  onRespondToRequest,
  onOpenFriendVault,
  onOpenCreateGroupChat,
  onOpenJoinGroupChat,
}: FriendsDrawerProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedGroupId, setCopiedGroupId] = useState<string | null>(null);

  const onlineSet = new Set(onlineUserIds);

  const pendingIncoming = friendships.filter(
    (item) => item.status === "PENDING" && item.addressee_id === currentUserId
  );
  const acceptedFriends = friendships.filter(
    (item) => item.status === "ACCEPTED"
  );

  const handleAction = async (
    friendshipId: string,
    decision: "ACCEPTED" | "DECLINED"
  ) => {
    setBusyId(friendshipId);
    try {
      await onRespondToRequest(friendshipId, decision);
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyInvite = async (group: GroupChatSummary) => {
    try {
      const url = `${window.location.origin}/chat?invite=${group.invite_code}`;
      await navigator.clipboard.writeText(url);
      setCopiedGroupId(group.id);
      setTimeout(() => setCopiedGroupId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const content = (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-white">
            Friends &amp; Group Chats
          </h2>
          {pendingIncoming.length > 0 && (
            <span className="rounded-full bg-violet-500/25 px-2 py-0.5 text-[10px] font-bold text-violet-200">
              {pendingIncoming.length} new
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white xl:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        {/* Pending Incoming Requests (only rendered when requests exist) */}
        {pendingIncoming.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
              Pending Friend Requests
            </h3>
            {pendingIncoming.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl border border-violet-400/25 bg-white/[0.04] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {req.peer.full_name}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">
                      @{req.peer.username}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleAction(req.id, "ACCEPTED")}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {busyId === req.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleAction(req.id, "DECLINED")}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/10 disabled:opacity-60"
                  >
                    <X className="h-3 w-3" />
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Friends Online Horizontal Avatar Row */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-300">
              Friends Online
            </h3>
            {acceptedFriends.length > 0 && (
              <span className="text-[11px] text-slate-500">
                {acceptedFriends.length} total
              </span>
            )}
          </div>

          {acceptedFriends.length === 0 ? (
            <p className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-xs leading-relaxed text-slate-400">
              Add friends during 1-on-1 matches to message, call, or invite
              them to a Group Chat.
            </p>
          ) : (
            <div className="flex items-start gap-3 overflow-x-auto pb-1">
              {acceptedFriends.map((friend) => {
                const isLive =
                  onlineSet.has(friend.peer.id) || friend.peer.is_online;
                const firstName = friend.peer.full_name.split(" ")[0];

                return (
                  <button
                    key={friend.id}
                    type="button"
                    onClick={() => {
                      onOpenFriendVault(friend);
                      onCloseMobile();
                    }}
                    title={`Open Friend Vault with ${friend.peer.full_name}`}
                    className="group flex shrink-0 flex-col items-center gap-1.5"
                  >
                    <div className="relative flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-indigo-500/30 to-violet-500/30 text-xs font-bold text-white transition group-hover:border-violet-400">
                      {friend.peer.full_name.slice(0, 2).toUpperCase()}
                      <span
                        className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#0B0A16] ${
                          isLive ? "bg-emerald-400" : "bg-slate-600"
                        }`}
                      />
                    </div>
                    <span className="max-w-[52px] truncate text-[11px] text-slate-400 group-hover:text-white">
                      {firstName}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Group Chats Section */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold text-slate-300">Group Chats</h3>

          {/* Form a Group Chat Card */}
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-400/25 bg-indigo-500/15 text-indigo-300">
                <Users className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">
                  Form a Group Chat
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                  Form a GC with friends you make on DormRoom
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenCreateGroupChat();
              }}
              className="uiverse-glow-btn mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-3.5 py-2.5 text-xs font-bold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Group Chat
            </button>
          </div>

          {/* Join a Group Chat Card */}
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200">
                <LogIn className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">
                  Join a Group Chat
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                  Enter an invite code or link to jump in
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenJoinGroupChat();
              }}
              className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-xs font-semibold text-slate-100 transition hover:border-violet-400/40 hover:bg-white/[0.08]"
            >
              <ArrowRight className="h-3.5 w-3.5 text-violet-300" />
              Join Group Chat
            </button>
          </div>

          {/* Active Group Chats (if any joined/created) */}
          {groupChats.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-medium text-slate-400">
                Your Group Chats ({groupChats.length})
              </p>
              {groupChats.slice(0, 4).map((group) => (
                <div
                  key={group.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5"
                >
                  <Link
                    href={`/chat?group=${group.id}`}
                    className="min-w-0 flex-1"
                  >
                    <p className="truncate text-xs font-semibold text-white hover:text-violet-300">
                      {group.name}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {group.member_count} member
                      {group.member_count === 1 ? "" : "s"} &middot; Code:{" "}
                      <span className="font-mono text-slate-300">
                        {group.invite_code}
                      </span>
                    </p>
                  </Link>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite(group)}
                      title="Copy invite link"
                      className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:text-white"
                    >
                      {copiedGroupId === group.id ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                    <Link
                      href={`/chat?group=${group.id}`}
                      title="Open in Chat"
                      className="rounded-lg border border-violet-400/30 bg-violet-500/15 p-1.5 text-violet-200 hover:bg-violet-500/25"
                    >
                      <MessageSquare className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Bottom Dashed Quick-Action Tile */}
          <div className="pt-1">
            <p className="mb-2 text-xs font-medium text-slate-300">
              Invite friends you&apos;ve met and chat anytime
            </p>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenCreateGroupChat();
              }}
              className="flex w-full items-center gap-2.5 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-3.5 py-3 text-left text-xs text-slate-400 transition hover:border-violet-400/40 hover:bg-white/[0.04] hover:text-slate-200"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <span className="leading-snug">
                Start a group chat with friends from matches &amp; hangouts
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-80 shrink-0 border-l border-white/[0.07] bg-[#0F0D1D]/85 backdrop-blur-xl xl:block xl:w-[340px]">
        {content}
      </aside>

      {/* Mobile / tablet slide-over drawer */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Friends and Group Chats"
        >
          <div className="h-full w-full max-w-sm border-l border-white/[0.1] bg-[#0F0D1D]/95 shadow-2xl backdrop-blur-xl">
            {content}
          </div>
        </div>
      )}
    </>
  );
}
