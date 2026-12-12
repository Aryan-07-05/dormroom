import { NextResponse } from "next/server";
import {
  callMatchmakingAdminAction,
  logAdminAction,
  requireAdmin,
} from "@/lib/admin-auth";

interface RoomAdminActionBody {
  action: "kick_user" | "close_room";
  userId?: string;
  roomId?: string;
  reason?: string;
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const result = await callMatchmakingAdminAction({ action: "list_rooms" });
  if (!result.ok) {
    return NextResponse.json(
      {
        rooms: [],
        onlineCount: 0,
        socketConnected: false,
        error: result.error,
      },
      { status: 200 }
    );
  }

  return NextResponse.json({
    rooms: result.rooms ?? [],
    onlineCount: result.onlineCount ?? 0,
    settings: result.settings,
    socketConnected: true,
  });
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: RoomAdminActionBody;
  try {
    body = (await request.json()) as RoomAdminActionBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.action === "kick_user") {
    if (!body.userId) {
      return NextResponse.json(
        { error: "userId is required for kick_user." },
        { status: 400 }
      );
    }

    if (body.userId === auth.admin.id) {
      return NextResponse.json(
        { error: "Admins cannot kick their own active session." },
        { status: 400 }
      );
    }

    const result = await callMatchmakingAdminAction({
      action: "kick_user",
      userId: body.userId,
      reason: body.reason || "Disconnected by moderation.",
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Failed to kick user." },
        { status: 502 }
      );
    }

    await logAdminAction({
      actorId: auth.admin.id,
      action: "ADMIN_KICK_USER",
      targetId: body.userId,
      reason: body.reason ?? null,
      supabaseAdmin: auth.supabaseAdmin,
    });

    return NextResponse.json({ ok: true });
  }

  if (body.action === "close_room") {
    if (!body.roomId) {
      return NextResponse.json(
        { error: "roomId is required for close_room." },
        { status: 400 }
      );
    }

    const result = await callMatchmakingAdminAction({
      action: "close_room",
      roomId: body.roomId,
      reason: body.reason || "Room closed by moderation.",
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Failed to close room." },
        { status: 502 }
      );
    }

    await logAdminAction({
      actorId: auth.admin.id,
      action: "ADMIN_CLOSE_ROOM",
      targetId: body.roomId,
      reason: body.reason ?? null,
      supabaseAdmin: auth.supabaseAdmin,
    });

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
