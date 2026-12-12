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
  User,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";
import { BrandMark } from "@/components/ui/BrandMark";

interface DormRoomHeaderProps {
  profile: Profile;
  onlineCount?: number;
  isSocketConnected?: boolean;
  isOnline?: boolean;
  onToggleOnline?: () => void;
  pendingFriendCount?: number;
  onOpenFriendsDrawer?: () => void;
  onBeforeSignOut?: () => void;
}

const NAV_ITEMS = [
  { href: "/lobby", label: "Lobby", icon: Radio },
  { href: "/chat", label: "Live Chat", icon: MessageSquare },
  { href: "/lounges", label: "Campus Lounges", icon: Sparkles },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/profile", label: "Profile", icon: User },
] as const;

export function DormRoomHeader({
  profile,
  onlineCount,
  isSocketConnected = true,
  isOnline = true,
  onToggleOnline,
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
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0B0A16]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand + Primary Navigation */}
        <div className="flex min-w-0 items-center gap-4 lg:gap-6">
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

        {/* Right: Live Count, Status, Badges, Profile & Actions */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {typeof onlineCount === "number" && (
            <div
              className="hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 xl:inline-flex"
              title={
                isSocketConnected
                  ? "Connected to DormRoom live network"
                  : "Connecting to live server"
              }
            >
              {isSocketConnected ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>{onlineCount.toLocaleString()} Online</span>
            </div>
          )}

          {isVerifiedStudent ? (
            <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 lg:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[160px] truncate">
                Verified &bull; {profile.university_name}
              </span>
            </div>
          ) : (
            <div className="hidden items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-200 lg:inline-flex">
              <Globe2 className="h-3.5 w-3.5 shrink-0" />
              <span>Open Lounge &bull; Everyone</span>
            </div>
          )}

          {onToggleOnline && (
            <button
              type="button"
              onClick={onToggleOnline}
              title="Toggle your online status"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-400/35"
            >
              <span className="relative flex h-2 w-2">
                {isOnline && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    isOnline ? "bg-emerald-400" : "bg-slate-500"
                  }`}
                />
              </span>
              <span className="hidden sm:inline">
                {isOnline ? "Online" : "Away"}
              </span>
            </button>
          )}

          {profile.role === "ADMIN" && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              <span className="hidden sm:inline">Admin</span>
            </Link>
          )}

          {onOpenFriendsDrawer && (
            <button
              type="button"
              onClick={onOpenFriendsDrawer}
              className="relative inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-400/35 xl:hidden"
            >
              <Users className="h-4 w-4 text-violet-300" />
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
            className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] py-1 pl-1.5 pr-3 text-xs font-medium text-slate-200 transition hover:border-violet-400/40 sm:inline-flex"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-[10px] font-bold text-white">
              {profile.full_name.slice(0, 2).toUpperCase()}
            </span>
            <span>{firstName}</span>
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            title="Sign out"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:text-white disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Sign out</span>
          </button>
        </div>
      </div>

      {/* Mobile Navigation Strip */}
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
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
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
