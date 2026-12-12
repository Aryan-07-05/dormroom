import { NextResponse } from "next/server";
import {
  callMatchmakingAdminAction,
  fetchRuntimeSettings,
  requireAdmin,
} from "@/lib/admin-auth";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const nowIso = new Date().toISOString();

  const [
    { count: totalUsers },
    { count: bannedOrSuspendedUsers },
    { count: openReports },
    settings,
    roomsSnapshot,
  ] = await Promise.all([
    auth.supabaseAdmin
      .from("profiles")
      .select("id", { count: "exact", head: true }),
    auth.supabaseAdmin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .or(`is_banned.eq.true,suspended_until.gt.${nowIso}`),
    auth.supabaseAdmin
      .from("reports")
      .select("id", { count: "exact", head: true })
      .eq("status", "OPEN"),
    fetchRuntimeSettings(auth.supabaseAdmin),
    callMatchmakingAdminAction({ action: "list_rooms" }),
  ]);

  return NextResponse.json({
    counts: {
      totalUsers: totalUsers ?? 0,
      restrictedUsers: bannedOrSuspendedUsers ?? 0,
      openReports: openReports ?? 0,
      onlineCount: roomsSnapshot.onlineCount ?? null,
      activeRoomsCount: roomsSnapshot.rooms?.length ?? null,
    },
    settings,
    socketConnected: roomsSnapshot.ok,
    socketError: roomsSnapshot.ok ? null : roomsSnapshot.error ?? null,
  });
}
