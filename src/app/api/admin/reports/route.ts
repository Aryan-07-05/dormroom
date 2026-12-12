import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";

interface RawReportRow {
  id: string;
  reporter_id: string;
  reported_id: string;
  reason: string;
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  reviewed_by: string | null;
  reviewed_at: string | null;
  resolution_note: string | null;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get("status")?.toUpperCase();

  let query = auth.supabaseAdmin
    .from("reports")
    .select(
      "id, reporter_id, reported_id, reason, status, reviewed_by, reviewed_at, resolution_note, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (
    statusFilter === "OPEN" ||
    statusFilter === "RESOLVED" ||
    statusFilter === "DISMISSED"
  ) {
    query = query.eq("status", statusFilter);
  }

  const { data: rawReports, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (rawReports ?? []) as RawReportRow[];
  const userIds = Array.from(
    new Set(rows.flatMap((r) => [r.reporter_id, r.reported_id]))
  );

  const profileMap = new Map<
    string,
    {
      id: string;
      full_name: string;
      username: string;
      email: string | null;
      is_banned: boolean;
      suspended_until: string | null;
      account_type: "STUDENT" | "OPEN_GUEST";
    }
  >();

  if (userIds.length > 0) {
    const { data: profiles } = await auth.supabaseAdmin
      .from("profiles")
      .select(
        "id, full_name, username, email, is_banned, suspended_until, account_type"
      )
      .in("id", userIds);

    for (const p of profiles ?? []) {
      profileMap.set(p.id, p);
    }
  }

  const reports = rows.map((row) => ({
    ...row,
    reporter: profileMap.get(row.reporter_id) ?? null,
    reported: profileMap.get(row.reported_id) ?? null,
  }));

  return NextResponse.json({ reports });
}
