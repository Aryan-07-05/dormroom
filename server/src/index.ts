import "dotenv/config";
import crypto from "node:crypto";
import http from "node:http";
import cors from "cors";
import express from "express";
import { Server, type Socket } from "socket.io";
import { supabaseAdmin } from "./lib/supabase";
import {
  MatchmakingManager,
  toPartnerPayload,
} from "./matchmaking/MatchmakingManager";
import type {
  AuthenticatedProfile,
  CrossCollegeRegion,
  DirectCallType,
  JoinQueuePayload,
  MatchModality,
  MatchScope,
  RuntimeSettings,
} from "./types";

const PORT = Number(process.env.PORT ?? 4000);
const rawOrigins = process.env.CORS_ORIGIN ?? "http://localhost:3000";
const allowedOrigins = rawOrigins
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const app = express();
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json());

const manager = new MatchmakingManager();

let runtimeSettings: RuntimeSettings = {
  open_lounge_enabled: true,
  student_lounge_enabled: true,
  video_unlock_enabled: true,
};

async function loadInitialRuntimeSettings() {
  try {
    const { data } = await supabaseAdmin
      .from("app_runtime_settings")
      .select("open_lounge_enabled, student_lounge_enabled, video_unlock_enabled")
      .eq("id", 1)
      .maybeSingle();

    if (data) {
      runtimeSettings = {
        open_lounge_enabled: Boolean(data.open_lounge_enabled),
        student_lounge_enabled: Boolean(data.student_lounge_enabled),
        video_unlock_enabled: Boolean(data.video_unlock_enabled),
      };
    }
  } catch {
    // Keep defaults if migration table has not been applied yet
  }
}

void loadInitialRuntimeSettings();

function isProfileRestricted(profile: {
  is_banned?: boolean | null;
  suspended_until?: string | null;
}): boolean {
  if (profile.is_banned) return true;
  if (profile.suspended_until) {
    const until = Date.parse(profile.suspended_until);
    if (!Number.isNaN(until) && until > Date.now()) {
      return true;
    }
  }
  return false;
}

function verifyAdminInternalSecret(provided: unknown): boolean {
  const expected = process.env.ADMIN_INTERNAL_SECRET;
  if (!expected || typeof provided !== "string" || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    onlineCount: manager.getOnlineUserCount(),
    settings: runtimeSettings,
  });
});

app.post("/internal/admin/action", (req, res) => {
  if (!process.env.ADMIN_INTERNAL_SECRET) {
    res.status(503).json({
      ok: false,
      error: "ADMIN_INTERNAL_SECRET is not configured on matchmaking server.",
    });
    return;
  }

  const providedSecret = req.headers["x-admin-internal-secret"];
  if (!verifyAdminInternalSecret(providedSecret)) {
    res.status(401).json({ ok: false, error: "Unauthorized internal admin request." });
    return;
  }

  const body = (req.body ?? {}) as {
    action?: string;
    userId?: string;
    roomId?: string;
    reason?: string;
    settings?: Partial<RuntimeSettings>;
  };

  if (body.action === "list_rooms") {
    res.json({
      ok: true,
      rooms: manager.listActiveRooms(),
      onlineCount: manager.getOnlineUserCount(),
      settings: runtimeSettings,
    });
    return;
  }

  if (body.action === "kick_user" && body.userId) {
    const socketIds = manager.getSocketsForUser(body.userId);
    for (const sid of socketIds) {
      const targetSocket = io.sockets.sockets.get(sid);
      if (targetSocket) {
        tearDownAndNotifyPartner(targetSocket, "disconnected", false);
        manager.removeFromQueue(sid);
        targetSocket.emit("force_disconnect", {
          reason: body.reason || "Your session was closed by moderation.",
        });
        targetSocket.disconnect(true);
      }
    }

    const userCalls = manager.getDirectCallsForUser(body.userId);
    for (const session of userCalls) {
      manager.removeDirectCall(session.friendshipId);
      const otherId =
        session.callerId === body.userId ? session.calleeId : session.callerId;
      emitToUser(otherId, "direct_call_end", {
        friendshipId: session.friendshipId,
        endedBy: body.userId,
      });
    }

    res.json({ ok: true, disconnectedSockets: socketIds.length });
    return;
  }

  if (body.action === "close_room" && body.roomId) {
    const closed = manager.closeRoomById(body.roomId);
    if (!closed) {
      res.json({ ok: true, closed: false });
      return;
    }

    const closePayload = {
      roomId: closed.roomId,
      reason: body.reason || "This room was closed by a moderator.",
    };

    io.sockets.sockets.get(closed.socketAId)?.leave(closed.roomId);
    io.sockets.sockets.get(closed.socketBId)?.leave(closed.roomId);
    emitToUser(closed.userAId, "room_closed_by_admin", closePayload);
    emitToUser(closed.userBId, "room_closed_by_admin", closePayload);

    res.json({ ok: true, closed: true });
    return;
  }

  if (body.action === "sync_settings" && body.settings) {
    runtimeSettings = {
      open_lounge_enabled:
        typeof body.settings.open_lounge_enabled === "boolean"
          ? body.settings.open_lounge_enabled
          : runtimeSettings.open_lounge_enabled,
      student_lounge_enabled:
        typeof body.settings.student_lounge_enabled === "boolean"
          ? body.settings.student_lounge_enabled
          : runtimeSettings.student_lounge_enabled,
      video_unlock_enabled:
        typeof body.settings.video_unlock_enabled === "boolean"
          ? body.settings.video_unlock_enabled
          : runtimeSettings.video_unlock_enabled,
    };

    io.emit("runtime_settings", runtimeSettings);
    res.json({ ok: true, settings: runtimeSettings });
    return;
  }

  res.status(400).json({ ok: false, error: "Unsupported admin action." });
});

const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Authenticate every socket connection via Supabase JWT + verified profile check
io.use(async (socket, next) => {
  try {
    const authToken =
      typeof socket.handshake.auth?.token === "string"
        ? socket.handshake.auth.token
        : null;

    const headerToken =
      typeof socket.handshake.headers.authorization === "string" &&
      socket.handshake.headers.authorization.startsWith("Bearer ")
        ? socket.handshake.headers.authorization.slice(7)
        : null;

    const token = authToken ?? headerToken;
    if (!token) {
      return next(new Error("Missing authentication token."));
    }

    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return next(new Error("Invalid or expired session token."));
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, full_name, username, account_type, role, is_banned, suspended_until, university_name, university_domain, city, country, major_or_stream, interests, vibe_intent, is_verified"
      )
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return next(new Error("Profile not found."));
    }

    if (isProfileRestricted(profile)) {
      return next(new Error("Your account is currently suspended or banned."));
    }

    const hasLobbyAccess =
      profile.is_verified || profile.account_type === "OPEN_GUEST";

    if (!hasLobbyAccess) {
      return next(new Error("Student verification required."));
    }

    socket.data.profile = {
      ...profile,
      account_type: profile.account_type ?? "STUDENT",
    } as AuthenticatedProfile;
    return next();
  } catch {
    return next(new Error("Authentication check failed."));
  }
});

function emitOnlineCount() {
  io.emit("online_count", {
    onlineCount: manager.getOnlineUserCount(),
    onlineUserIds: manager.getOnlineUserIds(),
  });
}

function emitToUser(userId: string, event: string, payload: unknown) {
  const socketIds = manager.getSocketsForUser(userId);
  for (const sid of socketIds) {
    io.to(sid).emit(event, payload);
  }
}

function relayWebRtcSignal(
  socket: Socket,
  senderUserId: string,
  event:
    | "webrtc_offer"
    | "webrtc_answer"
    | "webrtc_ice_candidate"
    | "webrtc_ice_restart",
  payload: {
    roomId?: string;
    friendshipId?: string;
    offer?: unknown;
    answer?: unknown;
    candidate?: unknown;
  }
) {
  if (payload?.roomId) {
    const partnerSocketId = manager.getPartnerSocketId(
      payload.roomId,
      socket.id
    );
    if (!partnerSocketId) return;
    io.to(partnerSocketId).emit(event, payload);
    return;
  }

  if (payload?.friendshipId) {
    const session = manager.getDirectCall(payload.friendshipId);
    if (!session) return;
    if (
      session.callerId !== senderUserId &&
      session.calleeId !== senderUserId
    ) {
      return;
    }
    const targetUserId =
      session.callerId === senderUserId ? session.calleeId : session.callerId;
    emitToUser(targetUserId, event, payload);
  }
}

function toPeerSummary(profile: AuthenticatedProfile) {
  return {
    id: profile.id,
    full_name: profile.full_name,
    username: profile.username,
    account_type: profile.account_type ?? "STUDENT",
    university_name: profile.university_name,
    city: profile.city,
    vibe_intent: profile.vibe_intent,
    is_verified: profile.is_verified,
    is_online: true,
  };
}

async function handleQueueJoin(
  socket: Socket,
  profile: AuthenticatedProfile,
  payload?: JoinQueuePayload
) {
  // Enforce fresh ban/suspension check against Supabase on every queue entry
  const { data: freshStatus } = await supabaseAdmin
    .from("profiles")
    .select("is_banned, suspended_until")
    .eq("id", profile.id)
    .maybeSingle();

  if (freshStatus && isProfileRestricted(freshStatus)) {
    socket.emit("force_disconnect", {
      reason: "Your account is currently suspended or banned.",
    });
    socket.disconnect(true);
    return;
  }

  const isOpenGuest =
    profile.account_type === "OPEN_GUEST" || !profile.is_verified;

  let scope: MatchScope =
    payload?.scope === "OPEN_LOUNGE"
      ? "OPEN_LOUNGE"
      : payload?.scope === "CROSS_COLLEGE"
      ? "CROSS_COLLEGE"
      : "MY_CAMPUS";

  if (isOpenGuest) {
    scope = "OPEN_LOUNGE";
  }

  if (scope === "OPEN_LOUNGE" && !runtimeSettings.open_lounge_enabled) {
    socket.emit("socket_error", {
      message: "Open Lounge matchmaking is temporarily paused by moderation.",
    });
    return;
  }

  if (scope !== "OPEN_LOUNGE" && !runtimeSettings.student_lounge_enabled) {
    socket.emit("socket_error", {
      message: "Student lounge matchmaking is temporarily paused by moderation.",
    });
    return;
  }

  const crossCollegeRegion: CrossCollegeRegion =
    payload?.crossCollegeRegion === "CITY" ? "CITY" : "GLOBAL";

  const modality: MatchModality =
    payload?.modality === "text" ? "text" : "audio";

  const paired = manager.enqueueOrMatch(
    socket.id,
    profile,
    scope,
    crossCollegeRegion,
    modality
  );

  if (!paired) {
    socket.emit("queue_joined", { scope, crossCollegeRegion, modality });
    return;
  }

  const { room, queuedPartnerSocketId, incomingSocketId } = paired;
  const queuedPartnerSocket = io.sockets.sockets.get(queuedPartnerSocketId);
  const incomingSocket = io.sockets.sockets.get(incomingSocketId);

  queuedPartnerSocket?.join(room.roomId);
  incomingSocket?.join(room.roomId);

  io.to(queuedPartnerSocketId).emit("match_found", {
    roomId: room.roomId,
    isInitiator: true,
    modality: room.modality,
    partner: toPartnerPayload(room.profileB),
  });

  io.to(incomingSocketId).emit("match_found", {
    roomId: room.roomId,
    isInitiator: false,
    modality: room.modality,
    partner: toPartnerPayload(room.profileA),
  });
}

function tearDownAndNotifyPartner(
  socket: Socket,
  reason: "skipped" | "ended" | "disconnected",
  recordSkipPair: boolean
) {
  const teardown = manager.leaveActiveRoom(socket.id, recordSkipPair);
  if (!teardown) return;

  socket.leave(teardown.roomId);
  const partnerSocket = io.sockets.sockets.get(teardown.partnerSocketId);
  partnerSocket?.leave(teardown.roomId);

  io.to(teardown.partnerSocketId).emit("partner_left", {
    roomId: teardown.roomId,
    reason,
  });
}

io.on("connection", async (socket) => {
  const profile = socket.data.profile as AuthenticatedProfile;

  manager.registerSocket(socket.id, profile.id);
  void supabaseAdmin
    .from("profiles")
    .update({ is_online: true })
    .eq("id", profile.id);

  emitOnlineCount();
  socket.emit("runtime_settings", runtimeSettings);

  socket.on("join_queue", (payload: JoinQueuePayload) => {
    // Clean up any stale room before queueing
    tearDownAndNotifyPartner(socket, "ended", false);
    void handleQueueJoin(socket, profile, payload);
  });

  socket.on("cancel_queue", () => {
    manager.removeFromQueue(socket.id);
    manager.clearLastPartner(profile.id);
    socket.emit("queue_cancelled");
  });

  socket.on(
    "chat_message",
    (payload: { roomId?: string; text?: string }) => {
      const text = typeof payload?.text === "string" ? payload.text.trim() : "";
      if (!text || text.length > 1000) return;

      const activeRoom = manager.getRoomForSocket(socket.id);
      if (!activeRoom || activeRoom.roomId !== payload?.roomId) return;

      io.to(activeRoom.roomId).emit("chat_message", {
        id: crypto.randomUUID(),
        roomId: activeRoom.roomId,
        senderId: profile.id,
        senderName: profile.full_name,
        text,
        createdAt: new Date().toISOString(),
      });
    }
  );

  // WebRTC P2P signaling strictly scoped to active random roomId or accepted direct friendshipId
  socket.on(
    "webrtc_offer",
    (payload: { roomId?: string; friendshipId?: string; offer?: unknown }) => {
      if (!payload?.offer) return;
      relayWebRtcSignal(socket, profile.id, "webrtc_offer", payload);
    }
  );

  socket.on(
    "webrtc_answer",
    (payload: { roomId?: string; friendshipId?: string; answer?: unknown }) => {
      if (!payload?.answer) return;
      relayWebRtcSignal(socket, profile.id, "webrtc_answer", payload);
    }
  );

  socket.on(
    "webrtc_ice_candidate",
    (payload: {
      roomId?: string;
      friendshipId?: string;
      candidate?: unknown;
    }) => {
      if (!payload?.candidate) return;
      relayWebRtcSignal(socket, profile.id, "webrtc_ice_candidate", payload);
    }
  );

  socket.on(
    "webrtc_ice_restart",
    (payload: { roomId?: string; friendshipId?: string }) => {
      if (!payload?.roomId && !payload?.friendshipId) return;
      relayWebRtcSignal(socket, profile.id, "webrtc_ice_restart", payload);
    }
  );

  // Blind-Vibe mutual video unlock signaling
  socket.on("request_video_unlock", (payload: { roomId?: string }) => {
    if (!payload?.roomId) return;
    const room = manager.getRoomById(payload.roomId);
    if (!room || room.modality === "text") return;
    if (!runtimeSettings.video_unlock_enabled) {
      socket.emit("socket_error", {
        message: "Video unlock is temporarily paused by moderation.",
      });
      return;
    }
    const result = manager.recordVideoUnlockRequest(
      payload.roomId,
      socket.id,
      profile.id
    );
    if (!result) return;

    emitToUser(result.partnerUserId, "partner_wants_video", {
      roomId: payload.roomId,
    });

    if (result.mutual) {
      emitToUser(result.userAId, "video_unlocked", {
        roomId: payload.roomId,
      });
      emitToUser(result.userBId, "video_unlocked", {
        roomId: payload.roomId,
      });
    }
  });

  socket.on(
    "send_friend_request",
    async (payload: { roomId?: string; targetUserId?: string }) => {
      const activeRoom = manager.getRoomForSocket(socket.id);
      const targetUserId = payload?.targetUserId;

      if (!activeRoom || !targetUserId) return;
      if (payload?.roomId && activeRoom.roomId !== payload.roomId) return;

      const validPartnerId =
        activeRoom.userAId === profile.id
          ? activeRoom.userBId
          : activeRoom.userAId;

      if (targetUserId !== validPartnerId) return;

      // Check existing friendship in either direction
      const { data: existing } = await supabaseAdmin
        .from("friendships")
        .select("id, requester_id, addressee_id, status, created_at")
        .or(
          `and(requester_id.eq.${profile.id},addressee_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},addressee_id.eq.${profile.id})`
        )
        .maybeSingle();

      if (existing) {
        if (existing.status === "ACCEPTED") {
          socket.emit("friend_request_accepted", {
            friendshipId: existing.id,
            requesterId: existing.requester_id,
            addresseeId: existing.addressee_id,
            status: "ACCEPTED",
          });
          return;
        }

        // If partner already sent us a pending request, auto-accept both ways
        if (
          existing.requester_id === targetUserId &&
          existing.status === "PENDING"
        ) {
          const { data: updated, error: updateError } = await supabaseAdmin
            .from("friendships")
            .update({ status: "ACCEPTED" })
            .eq("id", existing.id)
            .select("id, requester_id, addressee_id, status, created_at")
            .single();

          if (!updateError && updated) {
            const partnerProfile =
              activeRoom.userAId === targetUserId
                ? activeRoom.profileA
                : activeRoom.profileB;

            emitToUser(profile.id, "friend_request_accepted", {
              friendshipId: updated.id,
              requesterId: updated.requester_id,
              addresseeId: updated.addressee_id,
              status: "ACCEPTED",
              createdAt: updated.created_at,
              peer: toPeerSummary(partnerProfile),
            });

            emitToUser(targetUserId, "friend_request_accepted", {
              friendshipId: updated.id,
              requesterId: updated.requester_id,
              addresseeId: updated.addressee_id,
              status: "ACCEPTED",
              createdAt: updated.created_at,
              peer: toPeerSummary(profile),
            });
          }
          return;
        }
      }

      const { data: inserted, error: upsertError } = await supabaseAdmin
        .from("friendships")
        .upsert(
          {
            requester_id: profile.id,
            addressee_id: targetUserId,
            status: "PENDING",
          },
          { onConflict: "requester_id,addressee_id" }
        )
        .select("id, requester_id, addressee_id, status, created_at")
        .single();

      if (upsertError || !inserted) {
        socket.emit("socket_error", {
          message: "Could not send friend request.",
        });
        return;
      }

      const partnerProfile =
        activeRoom.userAId === targetUserId
          ? activeRoom.profileA
          : activeRoom.profileB;

      // Notify requester so their Friends & Requests drawer updates immediately
      emitToUser(profile.id, "friend_request_sent", {
        friendship: {
          id: inserted.id,
          requester_id: inserted.requester_id,
          addressee_id: inserted.addressee_id,
          status: "PENDING",
          created_at: inserted.created_at,
          peer: toPeerSummary(partnerProfile),
        },
      });

      // Notify recipient in real time
      emitToUser(targetUserId, "friend_request_received", {
        friendship: {
          id: inserted.id,
          requester_id: inserted.requester_id,
          addressee_id: inserted.addressee_id,
          status: "PENDING",
          created_at: inserted.created_at,
          peer: toPeerSummary(profile),
        },
      });
    }
  );

  socket.on(
    "accept_friend_request",
    async (payload: { friendshipId?: string; requesterId?: string }) => {
      if (!payload?.friendshipId && !payload?.requesterId) return;

      let query = supabaseAdmin
        .from("friendships")
        .select("id, requester_id, addressee_id, status, created_at")
        .eq("addressee_id", profile.id)
        .eq("status", "PENDING");

      if (payload.friendshipId) {
        query = query.eq("id", payload.friendshipId);
      } else if (payload.requesterId) {
        query = query.eq("requester_id", payload.requesterId);
      }

      const { data: pendingRow, error: lookupError } = await query.maybeSingle();
      if (lookupError || !pendingRow) return;

      const { data: updated, error: updateError } = await supabaseAdmin
        .from("friendships")
        .update({ status: "ACCEPTED" })
        .eq("id", pendingRow.id)
        .select("id, requester_id, addressee_id, status, created_at")
        .single();

      if (updateError || !updated) return;

      const { data: requesterProfile } = await supabaseAdmin
        .from("profiles")
        .select(
          "id, full_name, username, account_type, university_name, city, vibe_intent, is_verified, is_online"
        )
        .eq("id", updated.requester_id)
        .maybeSingle();

      emitToUser(updated.addressee_id, "friend_request_accepted", {
        friendshipId: updated.id,
        requesterId: updated.requester_id,
        addresseeId: updated.addressee_id,
        status: "ACCEPTED",
        createdAt: updated.created_at,
        peer: requesterProfile ?? undefined,
      });

      emitToUser(updated.requester_id, "friend_request_accepted", {
        friendshipId: updated.id,
        requesterId: updated.requester_id,
        addresseeId: updated.addressee_id,
        status: "ACCEPTED",
        createdAt: updated.created_at,
        peer: toPeerSummary(profile),
      });
    }
  );

  socket.on("skip_match", (payload?: JoinQueuePayload) => {
    tearDownAndNotifyPartner(socket, "skipped", true);
    const fallbackConfig = manager.getLastQueueConfig(profile.id);
    void handleQueueJoin(socket, profile, {
      scope: payload?.scope ?? fallbackConfig.scope,
      crossCollegeRegion:
        payload?.crossCollegeRegion ?? fallbackConfig.crossCollegeRegion,
      modality: payload?.modality ?? fallbackConfig.modality,
    });
  });

  socket.on("leave_room", () => {
    tearDownAndNotifyPartner(socket, "ended", false);
    manager.removeFromQueue(socket.id);
    manager.clearLastPartner(profile.id);
  });

  // Direct Friend Vault audio/video call signaling (exclusively between ACCEPTED friends)
  socket.on(
    "direct_call_invite",
    async (payload: {
      friendshipId?: string;
      targetUserId?: string;
      callType?: DirectCallType;
    }) => {
      const friendshipId = payload?.friendshipId;
      const targetUserId = payload?.targetUserId;
      const callType: DirectCallType =
        payload?.callType === "VIDEO" ? "VIDEO" : "AUDIO";

      if (!friendshipId || !targetUserId || targetUserId === profile.id) return;

      const { data: friendship } = await supabaseAdmin
        .from("friendships")
        .select("id, requester_id, addressee_id, status")
        .eq("id", friendshipId)
        .eq("status", "ACCEPTED")
        .maybeSingle();

      if (!friendship) {
        socket.emit("direct_call_unavailable", {
          friendshipId,
          reason: "Direct calling is available only between accepted friends.",
        });
        return;
      }

      const isValidPair =
        (friendship.requester_id === profile.id &&
          friendship.addressee_id === targetUserId) ||
        (friendship.requester_id === targetUserId &&
          friendship.addressee_id === profile.id);

      if (!isValidPair) return;

      if (manager.getSocketsForUser(targetUserId).length === 0) {
        socket.emit("direct_call_unavailable", {
          friendshipId,
          reason: "Your friend is currently offline.",
        });
        return;
      }

      manager.setDirectCall({
        friendshipId,
        callerId: profile.id,
        calleeId: targetUserId,
        callType,
        status: "ringing",
        createdAt: Date.now(),
      });

      emitToUser(targetUserId, "direct_call_invite", {
        friendshipId,
        callType,
        caller: {
          id: profile.id,
          full_name: profile.full_name,
          username: profile.username,
          account_type: profile.account_type ?? "STUDENT",
          university_name: profile.university_name,
          is_verified: profile.is_verified,
        },
      });
    }
  );

  socket.on("direct_call_accept", async (payload: { friendshipId?: string }) => {
    const friendshipId = payload?.friendshipId;
    if (!friendshipId) return;

    const session = manager.getDirectCall(friendshipId);
    if (!session || session.calleeId !== profile.id) return;

    const { data: friendship } = await supabaseAdmin
      .from("friendships")
      .select("id, status")
      .eq("id", friendshipId)
      .eq("status", "ACCEPTED")
      .maybeSingle();

    if (!friendship) {
      manager.removeDirectCall(friendshipId);
      return;
    }

    session.status = "active";
    manager.setDirectCall(session);

    const acceptedPayload = {
      friendshipId,
      callType: session.callType,
      callerId: session.callerId,
      calleeId: session.calleeId,
    };

    emitToUser(session.callerId, "direct_call_accept", acceptedPayload);
    emitToUser(session.calleeId, "direct_call_accept", acceptedPayload);
  });

  socket.on("direct_call_reject", (payload: { friendshipId?: string }) => {
    const friendshipId = payload?.friendshipId;
    if (!friendshipId) return;

    const session = manager.getDirectCall(friendshipId);
    if (!session) return;
    if (session.callerId !== profile.id && session.calleeId !== profile.id) {
      return;
    }

    manager.removeDirectCall(friendshipId);
    const rejectPayload = { friendshipId, rejectedBy: profile.id };
    emitToUser(session.callerId, "direct_call_reject", rejectPayload);
    emitToUser(session.calleeId, "direct_call_reject", rejectPayload);
  });

  socket.on("direct_call_end", (payload: { friendshipId?: string }) => {
    const friendshipId = payload?.friendshipId;
    if (!friendshipId) return;

    const session = manager.getDirectCall(friendshipId);
    if (!session) return;
    if (session.callerId !== profile.id && session.calleeId !== profile.id) {
      return;
    }

    manager.removeDirectCall(friendshipId);
    const endPayload = { friendshipId, endedBy: profile.id };
    emitToUser(session.callerId, "direct_call_end", endPayload);
    emitToUser(session.calleeId, "direct_call_end", endPayload);
  });

  socket.on("disconnect", () => {
    tearDownAndNotifyPartner(socket, "disconnected", false);
    manager.unregisterSocket(socket.id);

    if (manager.getSocketsForUser(profile.id).length === 0) {
      void supabaseAdmin
        .from("profiles")
        .update({ is_online: false })
        .eq("id", profile.id);

      const userDirectCalls = manager.getDirectCallsForUser(profile.id);
      for (const session of userDirectCalls) {
        manager.removeDirectCall(session.friendshipId);
        const peerId =
          session.callerId === profile.id
            ? session.calleeId
            : session.callerId;
        emitToUser(peerId, "direct_call_end", {
          friendshipId: session.friendshipId,
          endedBy: profile.id,
        });
      }
    }

    emitOnlineCount();
  });
});

httpServer.listen(PORT, () => {
  console.log(`DormRoom matchmaking server listening on port ${PORT}`);
});
