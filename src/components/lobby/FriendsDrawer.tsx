"use client";

import { useState } from "react";
import {
  Check,
  Clock,
  Loader2,
  MessageSquareLock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { FriendshipRecord } from "@/types/database";

interface FriendsDrawerProps {
  currentUserId: string;
  friendships: FriendshipRecord[];
  onlineUserIds: string[];
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onRespondToRequest: (
    friendshipId: string,
    decision: "ACCEPTED" | "DECLINED"
  ) => Promise<void>;
  onOpenFriendVault: (friendship: FriendshipRecord) => void;
}

export function FriendsDrawer({
  currentUserId,
  friendships,
  onlineUserIds,
  isOpenMobile,
  onCloseMobile,
  onRespondToRequest,
  onOpenFriendVault,
}: FriendsDrawerProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const onlineSet = new Set(onlineUserIds);

  const pendingIncoming = friendships.filter(
    (item) => item.status === "PENDING" && item.addressee_id === currentUserId
  );
  const pendingOutgoing = friendships.filter(
    (item) => item.status === "PENDING" && item.requester_id === currentUserId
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

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Users className="h-4.5 w-4.5 text-indigo-400" />
          <h2 className="text-sm font-semibold text-white">
            Friends &amp; Requests
          </h2>
          {pendingIncoming.length > 0 && (
            <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
              {pendingIncoming.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close friends drawer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        {/* Pending Requests Section */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Pending Requests
            </h3>
            <span className="text-xs text-slate-500">
              {pendingIncoming.length + pendingOutgoing.length}
            </span>
          </div>

          {pendingIncoming.length === 0 && pendingOutgoing.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-canvas/50 p-4 text-center">
              <UserPlus className="mx-auto mb-2 h-5 w-5 text-slate-600" />
              <p className="text-xs text-slate-400">
                No pending requests right now.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingIncoming.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl border border-slate-800 bg-canvas/80 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {req.peer.full_name}
                      </p>
                      <p className="truncate text-xs text-slate-400">
                        @{req.peer.username} &middot;{" "}
                        {req.peer.is_verified &&
                        req.peer.account_type !== "OPEN_GUEST" &&
                        req.peer.university_name
                          ? req.peer.university_name
                          : "Open Lounge"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                      {req.peer.vibe_intent}
                    </span>
                  </div>

                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleAction(req.id, "ACCEPTED")}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                    >
                      {busyId === req.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleAction(req.id, "DECLINED")}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-surface-elevated px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 disabled:opacity-60"
                    >
                      <X className="h-3.5 w-3.5" />
                      Decline
                    </button>
                  </div>
                </div>
              ))}

              {pendingOutgoing.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800/70 bg-canvas/60 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-200">
                      {req.peer.full_name}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {req.peer.is_verified &&
                      req.peer.account_type !== "OPEN_GUEST" &&
                      req.peer.university_name
                        ? req.peer.university_name
                        : "Open Lounge"}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-800 px-2.5 py-0.5 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    Sent
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Accepted Friends Section */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Friend Vaults
            </h3>
            <span className="text-xs text-slate-500">
              {acceptedFriends.length}
            </span>
          </div>

          {acceptedFriends.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-canvas/50 p-4 text-center">
              <UserCheck className="mx-auto mb-2 h-5 w-5 text-slate-600" />
              <p className="text-xs leading-relaxed text-slate-400">
                Peers you connect with after a live chat unlock a private
                Friend Vault here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {acceptedFriends.map((friend) => {
                const isLive =
                  onlineSet.has(friend.peer.id) || friend.peer.is_online;

                return (
                  <button
                    key={friend.id}
                    type="button"
                    onClick={() => {
                      onOpenFriendVault(friend);
                      onCloseMobile();
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-canvas/80 px-3.5 py-3 text-left transition hover:border-indigo-500/50 hover:bg-slate-900/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-xs font-bold text-indigo-300">
                        {friend.peer.full_name.slice(0, 2).toUpperCase()}
                        <span
                          className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-canvas ${
                            isLive ? "bg-emerald-400" : "bg-slate-600"
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">
                          {friend.peer.full_name}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          @{friend.peer.username} &middot;{" "}
                          {friend.peer.is_verified &&
                          friend.peer.account_type !== "OPEN_GUEST" &&
                          friend.peer.university_name
                            ? friend.peer.university_name
                            : "Open Lounge"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`text-[10px] font-semibold ${
                          isLive ? "text-emerald-400" : "text-slate-500"
                        }`}
                      >
                        {isLive ? "Online" : "Offline"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-indigo-300">
                        <MessageSquareLock className="h-3 w-3" />
                        Vault
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-80 shrink-0 border-l border-white/[0.08] bg-[#141229]/75 backdrop-blur-xl xl:block xl:w-96">
        {content}
      </aside>

      {/* Mobile / tablet slide-over drawer */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Friends and Requests"
        >
          <div className="h-full w-full max-w-sm border-l border-white/[0.1] bg-[#141229]/95 shadow-2xl backdrop-blur-xl">
            {content}
          </div>
        </div>
      )}
    </>
  );
}
