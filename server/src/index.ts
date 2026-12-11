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
  MatchScope,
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

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    onlineCount: manager.getOnlineUserCount(),
  });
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
        "id, full_name, username, university_name, university_domain, city, country, major_or_stream, interests, vibe_intent, is_verified"
      )
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return next(new Error("Student profile not found."));
    }

    if (!profile.is_verified) {
      return next(new Error("Student verification required."));
    }

    socket.data.profile = profile as AuthenticatedProfile;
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
  event: "webrtc_offer" | "webrtc_answer" | "webrtc_ice_candidate",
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

function handleQueueJoin(
  socket: Socket,
  profile: AuthenticatedProfile,
  payload?: JoinQueuePayload
) {
  const scope: MatchScope =
    payload?.scope === "CROSS_COLLEGE" ? "CROSS_COLLEGE" : "MY_CAMPUS";
  const crossCollegeRegion: CrossCollegeRegion =
    payload?.crossCollegeRegion === "CITY" ? "CITY" : "GLOBAL";

  const paired = manager.enqueueOrMatch(
    socket.id,
    profile,
    scope,
    crossCollegeRegion
  );

  if (!paired) {
    socket.emit("queue_joined", { scope, crossCollegeRegion });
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
    partner: toPartnerPayload(room.profileB),
  });

  io.to(incomingSocketId).emit("match_found", {
    roomId: room.roomId,
    isInitiator: false,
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

  socket.on("join_queue", (payload: JoinQueuePayload) => {
    // Clean up any stale room before queueing
    tearDownAndNotifyPartner(socket, "ended", false);
    handleQueueJoin(socket, profile, payload);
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

  // Blind-Vibe mutual video unlock signaling
  socket.on("request_video_unlock", (payload: { roomId?: string }) => {
    if (!payload?.roomId) return;
    const result = manager.recordVideoUnlockRequest(
      payload.roomId,
      socket.id,
      profile.id
    );
    if (!result) return;

    io.to(result.partnerSocketId).emit("partner_wants_video", {
      roomId: payload.roomId,
    });

    if (result.mutual) {
      io.to(payload.roomId).emit("video_unlocked", {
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
              peer: {
                id: partnerProfile.id,
                full_name: partnerProfile.full_name,
                username: partnerProfile.username,
                university_name: partnerProfile.university_name,
                city: partnerProfile.city,
                vibe_intent: partnerProfile.vibe_intent,
                is_online: true,
              },
            });

            emitToUser(targetUserId, "friend_request_accepted", {
              friendshipId: updated.id,
              requesterId: updated.requester_id,
              addresseeId: updated.addressee_id,
              status: "ACCEPTED",
              createdAt: updated.created_at,
              peer: {
                id: profile.id,
                full_name: profile.full_name,
                username: profile.username,
                university_name: profile.university_name,
                city: profile.city,
                vibe_intent: profile.vibe_intent,
                is_online: true,
              },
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
          peer: {
            id: partnerProfile.id,
            full_name: partnerProfile.full_name,
            username: partnerProfile.username,
            university_name: partnerProfile.university_name,
            city: partnerProfile.city,
            vibe_intent: partnerProfile.vibe_intent,
            is_online: true,
          },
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
          peer: {
            id: profile.id,
            full_name: profile.full_name,
            username: profile.username,
            university_name: profile.university_name,
            city: profile.city,
            vibe_intent: profile.vibe_intent,
            is_online: true,
          },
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
          "id, full_name, username, university_name, city, vibe_intent, is_online"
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
        peer: {
          id: profile.id,
          full_name: profile.full_name,
          username: profile.username,
          university_name: profile.university_name,
          city: profile.city,
          vibe_intent: profile.vibe_intent,
          is_online: true,
        },
      });
    }
  );

  socket.on("skip_match", (payload?: JoinQueuePayload) => {
    tearDownAndNotifyPartner(socket, "skipped", true);
    const fallbackConfig = manager.getLastQueueConfig(profile.id);
    handleQueueJoin(socket, profile, {
      scope: payload?.scope ?? fallbackConfig.scope,
      crossCollegeRegion:
        payload?.crossCollegeRegion ?? fallbackConfig.crossCollegeRegion,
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
          university_name: profile.university_name,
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
