import { NextResponse } from "next/server";
import {
  callMatchmakingAdminAction,
  logAdminAction,
  requireAdmin,
} from "@/lib/admin-auth";

interface UpdateUserBody {
  is_banned?: boolean;
  suspended_until?: string | null;
  is_verified?: boolean;
  reason?: string;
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
    return NextResponse.json({ error: "User ID is required." }, { status: 400 });
  }

  let body: UpdateUserBody;
  try {
    body = (await request.json()) as UpdateUserBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    id === auth.admin.id &&
    (body.is_banned === true ||
      (body.suspended_until && Date.parse(body.suspended_until) > Date.now()))
  ) {
    return NextResponse.json(
      { error: "Admins cannot ban or suspend their own account." },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {};
  if (typeof body.is_banned === "boolean") {
    updates.is_banned = body.is_banned;
  }
  if (body.suspended_until !== undefined) {
    if (body.suspended_until === null || body.suspended_until === "") {
      updates.suspended_until = null;
    } else {
      const parsed = Date.parse(body.suspended_until);
      if (Number.isNaN(parsed)) {
        return NextResponse.json(
          { error: "Invalid suspended_until timestamp." },
          { status: 400 }
        );
      }
      updates.suspended_until = new Date(parsed).toISOString();
    }
  }
  if (typeof body.is_verified === "boolean") {
    updates.is_verified = body.is_verified;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid profile updates provided." },
      { status: 400 }
    );
  }

  const { data: updatedUser, error } = await auth.supabaseAdmin
    .from("profiles")
    .update(updates)
    .eq("id", id)
    .select(
      "id, email, full_name, username, role, account_type, university_name, is_verified, is_banned, suspended_until, is_online, created_at"
    )
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!updatedUser) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const shouldKickLive =
    updates.is_banned === true ||
    (typeof updates.suspended_until === "string" &&
      Date.parse(updates.suspended_until) > Date.now());

  let socketKickResult = null;
  if (shouldKickLive) {
    socketKickResult = await callMatchmakingAdminAction({
      action: "kick_user",
      userId: id,
      reason: body.reason || "Account restricted by moderation.",
    });
  }

  await logAdminAction({
    actorId: auth.admin.id,
    action: shouldKickLive ? "USER_RESTRICTED" : "USER_UPDATED",
    targetId: id,
    reason: body.reason ?? null,
    metadata: {
      updates,
      socketKicked: socketKickResult?.ok ?? false,
    },
    supabaseAdmin: auth.supabaseAdmin,
  });

  return NextResponse.json({
    user: updatedUser,
    socketKicked: socketKickResult?.ok ?? false,
  });
}
