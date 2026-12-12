import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(request.url);
  const rawQuery = (searchParams.get("q") ?? "").trim();
  const rawLimit = Number(searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(rawLimit)
    ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
    : 50;

  let query = auth.supabaseAdmin
    .from("profiles")
    .select(
      "id, email, full_name, username, role, account_type, university_name, is_verified, is_banned, suspended_until, is_online, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (rawQuery.length > 0) {
    const safePattern = `%${rawQuery.replace(/[,%()]/g, "")}%`;
    query = query.or(
      `email.ilike.${safePattern},username.ilike.${safePattern},full_name.ilike.${safePattern}`
    );
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ users: data ?? [] });
}
