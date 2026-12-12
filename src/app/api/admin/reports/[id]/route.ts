import { NextResponse } from "next/server";
import {
  callMatchmakingAdminAction,
  logAdminAction,
  requireAdmin,
} from "@/lib/admin-auth";

interface ResolveReportBody {
  status: "RESOLVED" | "DISMISSED";
  resolution_note?: string;
  banUser?: boolean;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json(
      { error: "Report ID is required." },
      { status: 400 }
    );
  }

  let body: ResolveReportBody;
  try {
    body = (await request.json()) as ResolveReportBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.status !== "RESOLVED" && body.status !== "DISMISSED") {
    return NextResponse.json(
      { error: "Status must be RESOLVED or DISMISSED." },
      { status: 400 }
    );
  }

  const { data: report, error: updateError } = await auth.supabaseAdmin
    .from("reports")
    .update({
      status: body.status,
      reviewed_by: auth.admin.id,
      reviewed_at: new Date().toISOString(),
      resolution_note: body.resolution_note?.trim() || null,
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  if (!report) {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }

  let bannedUser = false;
  let socketKicked = false;

  if (body.banUser && report.reported_id !== auth.admin.id) {
    const { error: banError } = await auth.supabaseAdmin
      .from("profiles")
      .update({ is_banned: true })
      .eq("id", report.reported_id);

    if (!banError) {
      bannedUser = true;
      const kickResult = await callMatchmakingAdminAction({
        action: "kick_user",
        userId: report.reported_id,
        reason: body.resolution_note || `Banned following report #${id}`,
      });
      socketKicked = kickResult.ok;
    }
  }

  await logAdminAction({
    actorId: auth.admin.id,
    action: bannedUser ? "REPORT_RESOLVED_AND_BAN" : `REPORT_${body.status}`,
    targetId: report.reported_id,
    reason: body.resolution_note ?? report.reason,
    metadata: {
      reportId: id,
      status: body.status,
      bannedUser,
      socketKicked,
    },
    supabaseAdmin: auth.supabaseAdmin,
  });

  return NextResponse.json({
    report,
    bannedUser,
    socketKicked,
  });
}
