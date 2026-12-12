"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  Globe2,
  LogOut,
  MessageSquare,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";
import { BrandMark } from "@/components/ui/BrandMark";

interface DormRoomHeaderProps {
  profile: Profile;
  onlineCount?: number;
  isSocketConnected?: boolean;
  modeLabel?: string;
  pendingFriendCount?: number;
  onOpenFriendsDrawer?: () => void;
  onBeforeSignOut?: () => void;
}

const NAV_ITEMS = [
  { href: "/lobby", label: "Lobby", icon: Radio },
  { href: "/lounges", label: "Lounges", icon: Sparkles },
  { href: "/chat", label: "Chat", icon: MessageSquare },
  { href: "/events", label: "Events", icon: CalendarDays },
] as const;

export function DormRoomHeader({
  profile,
  onlineCount,
  isSocketConnected = true,
  modeLabel,
  pendingFriendCount = 0,
  onOpenFriendsDrawer,
  onBeforeSignOut,
}: DormRoomHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const isOpenGuest = profile.account_type === "OPEN_GUEST";
  const isVerifiedStudent = profile.is_verified && !isOpenGuest;
  const firstName = profile.full_name.split(" ")[0] || profile.username;

  const resolvedModeLabel =
    modeLabel ??
    (isVerifiedStudent
      ? profile.university_name || "Verified Campus"
      : "Open Lounge");

  const handleSignOut = async () => {
    setIsSigningOut(true);
    onBeforeSignOut?.();
    await supabase
      .from("profiles")
      .update({ is_online: false })
      .eq("id", profile.id);
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0B0A16]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand + 4 Primary Navigation Links */}
        <div className="flex min-w-0 items-center gap-4 lg:gap-7">
          <Link href="/lobby" className="shrink-0">
            <BrandMark size="sm" />
          </Link>

          <nav
            className="hidden items-center gap-1 md:flex"
            aria-label="Primary navigation"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href !== "/lobby" && pathname.startsWith(item.href));

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border border-violet-400/35 bg-violet-500/15 text-white shadow-[0_0_20px_-6px_rgba(168,85,247,0.5)]"
                      : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active ? "text-violet-300" : "text-slate-400"
                    }`}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right: Compact Online Pill, Single Mode Pill, Optional Admin, Profile Pill */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {typeof onlineCount === "number" && (
            <div
              className="hidden items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-emerald-300 sm:inline-flex"
              title={
                isSocketConnected
                  ? "Connected to DormRoom live server"
                  : "Reconnecting to live server"
              }
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isSocketConnected ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span>{onlineCount.toLocaleString()} Online</span>
            </div>
          )}

          <div className="hidden items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 lg:inline-flex">
            {isVerifiedStudent ? (
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            ) : (
              <Globe2 className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
            )}
            <span className="max-w-[150px] truncate">{resolvedModeLabel}</span>
          </div>

          {profile.role === "ADMIN" && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              <span className="hidden sm:inline">Admin</span>
            </Link>
          )}

          {onOpenFriendsDrawer && (
            <button
              type="button"
              onClick={onOpenFriendsDrawer}
              className="relative inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-400/35 xl:hidden"
            >
              <Users className="h-3.5 w-3.5 text-violet-300" />
              <span className="hidden sm:inline">Friends</span>
              {pendingFriendCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-violet-500 px-1 text-[10px] font-bold text-white">
                  {pendingFriendCount}
                </span>
              )}
            </button>
          )}

          <Link
            href="/profile"
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.04] py-1 pl-1.5 pr-3 text-xs font-medium text-slate-100 transition hover:border-violet-400/40"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-[10px] font-bold text-white">
              {profile.full_name.slice(0, 2).toUpperCase()}
            </span>
            <span className="hidden sm:inline">{firstName}</span>
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            title="Sign out"
            aria-label="Sign out"
            className="inline-flex items-center justify-center rounded-full border border-white/[0.07] bg-white/[0.04] p-2 text-slate-400 transition hover:border-rose-500/40 hover:text-white disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Mobile Navigation Strip (4 items) */}
      <nav
        className="flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.06] px-4 py-2 md:hidden"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href ||
            (item.href !== "/lobby" && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                active
                  ? "border border-violet-400/35 bg-violet-500/20 text-white"
                  : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
