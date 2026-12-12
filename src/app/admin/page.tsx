import { redirect } from "next/navigation";
import {
  callMatchmakingAdminAction,
  fetchRuntimeSettings,
  requireAdmin,
} from "@/lib/admin-auth";
import { AdminDashboard } from "@/components/admin/AdminDashboard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const auth = await requireAdmin();

  if (!auth.ok) {
    if (auth.status === 401) {
      redirect("/");
    }
    redirect("/lobby");
  }

  const nowIso = new Date().toISOString();

  const [
    { count: totalUsers },
    { count: restrictedUsers },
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

  return (
    <AdminDashboard
      admin={auth.admin}
      initialOverview={{
        counts: {
          totalUsers: totalUsers ?? 0,
          restrictedUsers: restrictedUsers ?? 0,
          openReports: openReports ?? 0,
          onlineCount: roomsSnapshot.onlineCount ?? null,
          activeRoomsCount: roomsSnapshot.rooms?.length ?? null,
        },
        settings,
        socketConnected: roomsSnapshot.ok,
        socketError: roomsSnapshot.ok ? null : roomsSnapshot.error ?? null,
      }}
      initialRooms={roomsSnapshot.rooms ?? []}
    />
  );
}
