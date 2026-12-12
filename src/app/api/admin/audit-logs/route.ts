import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";

interface RawAuditRow {
  id: string;
  actor_id: string;
  action: string;
  target_id: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { data: rawLogs, error } = await auth.supabaseAdmin
    .from("admin_audit_logs")
    .select("id, actor_id, action, target_id, reason, metadata, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (rawLogs ?? []) as RawAuditRow[];
  const actorIds = Array.from(new Set(rows.map((r) => r.actor_id)));

  const actorMap = new Map<
    string,
    { id: string; full_name: string; username: string; email: string | null }
  >();

  if (actorIds.length > 0) {
    const { data: actors } = await auth.supabaseAdmin
      .from("profiles")
      .select("id, full_name, username, email")
      .in("id", actorIds);

    for (const actor of actors ?? []) {
      actorMap.set(actor.id, actor);
    }
  }

  const logs = rows.map((row) => ({
    ...row,
    actor: actorMap.get(row.actor_id) ?? null,
  }));

  return NextResponse.json({ logs });
}
