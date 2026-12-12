"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { createClient } from "@/lib/supabase/client";
import type {
  AppRuntimeSettings,
  CrossCollegeRegion,
  DirectCallPeer,
  DirectCallType,
  FriendshipRecord,
  MatchFoundPayload,
  MatchModality,
  MatchScope,
  RoomChatMessage,
} from "@/types/database";

export type QueueState = "idle" | "searching" | "matched";
export type PartnerLeftReason = "skipped" | "ended" | "disconnected" | null;
export type RoomFriendState = "none" | "sent" | "received" | "accepted";
export type DirectCallStatus =
  | "idle"
  | "outgoing_ringing"
  | "incoming_ringing"
  | "active";

export interface DirectCallState {
  status: DirectCallStatus;
  friendshipId: string | null;
  callType: DirectCallType;
  isInitiator: boolean;
  peer: DirectCallPeer | null;
  notice: string | null;
}

export interface FriendAcceptedEventPayload {
  friendshipId: string;
  requesterId: string;
  addresseeId: string;
  status: "ACCEPTED";
  createdAt?: string;
  peer?: FriendshipRecord["peer"];
}

interface UseMatchmakingSocketOptions {
  initialOnlineCount: number;
  initialRuntimeSettings?: AppRuntimeSettings;
  existingFriendships: FriendshipRecord[];
  onFriendRequestSent?: (friendship: FriendshipRecord) => void;
  onFriendRequestReceived?: (friendship: FriendshipRecord) => void;
  onFriendRequestAccepted?: (payload: FriendAcceptedEventPayload) => void;
  onForceDisconnect?: (reason: string) => void;
}

const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:4000";

export function useMatchmakingSocket({
  initialOnlineCount,
  initialRuntimeSettings,
  existingFriendships,
  onFriendRequestSent,
  onFriendRequestReceived,
  onFriendRequestAccepted,
  onForceDisconnect,
}: UseMatchmakingSocketOptions) {
  const supabase = useMemo(() => createClient(), []);
  const socketRef = useRef<Socket | null>(null);

  const [socketInstance, setSocketInstance] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState<number>(initialOnlineCount);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [runtimeSettings, setRuntimeSettings] = useState<AppRuntimeSettings>(
    initialRuntimeSettings ?? {
      id: 1,
      open_lounge_enabled: true,
      student_lounge_enabled: true,
      video_unlock_enabled: true,
    }
  );
  const [queueState, setQueueState] = useState<QueueState>("idle");
  const [activeRoom, setActiveRoom] = useState<MatchFoundPayload | null>(null);
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [partnerLeftReason, setPartnerLeftReason] =
    useState<PartnerLeftReason>(null);
  const [roomFriendState, setRoomFriendState] =
    useState<RoomFriendState>("none");
  const [incomingRoomFriendshipId, setIncomingRoomFriendshipId] = useState<
    string | null
  >(null);
  const [directCall, setDirectCall] = useState<DirectCallState>({
    status: "idle",
    friendshipId: null,
    callType: "AUDIO",
    isInitiator: false,
    peer: null,
    notice: null,
  });

  const directCallRef = useRef(directCall);
  directCallRef.current = directCall;

  const friendshipsRef = useRef(existingFriendships);
  friendshipsRef.current = existingFriendships;

  const activeRoomRef = useRef(activeRoom);
  activeRoomRef.current = activeRoom;

  const callbacksRef = useRef({
    onFriendRequestSent,
    onFriendRequestReceived,
    onFriendRequestAccepted,
    onForceDisconnect,
  });
  callbacksRef.current = {
    onFriendRequestSent,
    onFriendRequestReceived,
    onFriendRequestAccepted,
    onForceDisconnect,
  };

  useEffect(() => {
    let mounted = true;

    async function connectSocket() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!mounted || !session?.access_token) {
        return;
      }

      const socket = io(SOCKET_URL, {
        auth: {
          token: session.access_token,
        },
        transports: ["websocket", "polling"],
        autoConnect: true,
      });

      socketRef.current = socket;
      setSocketInstance(socket);

      socket.on("connect", () => {
        if (!mounted) return;
        setIsConnected(true);
        setConnectionError(null);
      });

      socket.on("disconnect", () => {
        if (!mounted) return;
        setIsConnected(false);
      });

      socket.on("connect_error", (err) => {
        if (!mounted) return;
        setIsConnected(false);
        setConnectionError(err.message || "Unable to reach matchmaking server.");
      });

      socket.on(
        "online_count",
        (payload: { onlineCount?: number; onlineUserIds?: string[] }) => {
          if (!mounted) return;
          if (typeof payload?.onlineCount === "number") {
            setOnlineCount(payload.onlineCount);
          }
          if (Array.isArray(payload?.onlineUserIds)) {
            setOnlineUserIds(payload.onlineUserIds);
          }
        }
      );

      socket.on("queue_joined", () => {
        if (!mounted) return;
        setQueueState("searching");
        setActiveRoom(null);
        setPartnerLeftReason(null);
      });

      socket.on("queue_cancelled", () => {
        if (!mounted) return;
        setQueueState("idle");
      });

      socket.on("match_found", (payload: MatchFoundPayload) => {
        if (!mounted) return;
        setQueueState("matched");
        setActiveRoom(payload);
        setMessages([]);
        setPartnerLeftReason(null);

        // Reflect any pre-existing friendship status with this partner
        const existing = friendshipsRef.current.find(
          (item) => item.peer.id === payload.partner.id
        );

        if (!existing) {
          setRoomFriendState("none");
          setIncomingRoomFriendshipId(null);
        } else if (existing.status === "ACCEPTED") {
          setRoomFriendState("accepted");
          setIncomingRoomFriendshipId(existing.id);
        } else if (existing.requester_id === payload.partner.id) {
          setRoomFriendState("received");
          setIncomingRoomFriendshipId(existing.id);
        } else {
          setRoomFriendState("sent");
          setIncomingRoomFriendshipId(existing.id);
        }
      });

      socket.on("chat_message", (msg: RoomChatMessage) => {
        if (!mounted) return;
        setMessages((prev) => [...prev, msg]);
      });

      socket.on(
        "partner_left",
        (payload: { roomId?: string; reason?: PartnerLeftReason }) => {
          if (!mounted) return;
          setPartnerLeftReason(payload?.reason ?? "ended");
        }
      );

      socket.on(
        "friend_request_sent",
        (payload: { friendship: FriendshipRecord }) => {
          if (!mounted || !payload?.friendship) return;
          if (
            activeRoomRef.current?.partner.id === payload.friendship.peer.id
          ) {
            setRoomFriendState("sent");
            setIncomingRoomFriendshipId(payload.friendship.id);
          }
          callbacksRef.current.onFriendRequestSent?.(payload.friendship);
        }
      );

      socket.on(
        "friend_request_received",
        (payload: { friendship: FriendshipRecord }) => {
          if (!mounted || !payload?.friendship) return;
          if (
            activeRoomRef.current?.partner.id === payload.friendship.peer.id
          ) {
            setRoomFriendState("received");
            setIncomingRoomFriendshipId(payload.friendship.id);
          }
          callbacksRef.current.onFriendRequestReceived?.(payload.friendship);
        }
      );

      socket.on(
        "friend_request_accepted",
        (payload: FriendAcceptedEventPayload) => {
          if (!mounted || !payload) return;
          const partnerId = activeRoomRef.current?.partner.id;
          if (
            partnerId &&
            (payload.requesterId === partnerId ||
              payload.addresseeId === partnerId)
          ) {
            setRoomFriendState("accepted");
            setIncomingRoomFriendshipId(payload.friendshipId);
          }
          callbacksRef.current.onFriendRequestAccepted?.(payload);
        }
      );

      socket.on("socket_error", (payload: { message?: string }) => {
        if (!mounted || !payload?.message) return;
        setConnectionError(payload.message);
        setQueueState((prev) => (prev === "searching" ? "idle" : prev));
      });

      socket.on(
        "runtime_settings",
        (payload: Partial<AppRuntimeSettings>) => {
          if (!mounted || !payload) return;
          setRuntimeSettings((prev) => ({
            ...prev,
            open_lounge_enabled:
              typeof payload.open_lounge_enabled === "boolean"
                ? payload.open_lounge_enabled
                : prev.open_lounge_enabled,
            student_lounge_enabled:
              typeof payload.student_lounge_enabled === "boolean"
                ? payload.student_lounge_enabled
                : prev.student_lounge_enabled,
            video_unlock_enabled:
              typeof payload.video_unlock_enabled === "boolean"
                ? payload.video_unlock_enabled
                : prev.video_unlock_enabled,
          }));
        }
      );

      socket.on(
        "room_closed_by_admin",
        (payload: { roomId?: string; reason?: string }) => {
          if (!mounted) return;
          setActiveRoom(null);
          setMessages([]);
          setPartnerLeftReason(null);
          setRoomFriendState("none");
          setIncomingRoomFriendshipId(null);
          setQueueState("idle");
          setConnectionError(
            payload?.reason || "This room was closed by a moderator."
          );
        }
      );

      socket.on(
        "force_disconnect",
        (payload: { reason?: string }) => {
          if (!mounted) return;
          const reason =
            payload?.reason || "Your session was closed by moderation.";
          setActiveRoom(null);
          setMessages([]);
          setQueueState("idle");
          setConnectionError(reason);
          callbacksRef.current.onForceDisconnect?.(reason);
        }
      );

      // Direct Friend Vault call events
      socket.on(
        "direct_call_invite",
        (payload: {
          friendshipId: string;
          callType: DirectCallType;
          caller: DirectCallPeer;
        }) => {
          if (!mounted || !payload?.friendshipId || !payload?.caller) return;
          setDirectCall({
            status: "incoming_ringing",
            friendshipId: payload.friendshipId,
            callType: payload.callType === "VIDEO" ? "VIDEO" : "AUDIO",
            isInitiator: false,
            peer: payload.caller,
            notice: null,
          });
        }
      );

      socket.on(
        "direct_call_accept",
        (payload: {
          friendshipId: string;
          callType: DirectCallType;
          callerId: string;
          calleeId: string;
        }) => {
          if (!mounted || !payload?.friendshipId) return;
          setDirectCall((prev) => {
            if (prev.friendshipId !== payload.friendshipId) return prev;
            return {
              ...prev,
              status: "active",
              callType: payload.callType,
              isInitiator: prev.status === "outgoing_ringing",
              notice: null,
            };
          });
        }
      );

      socket.on(
        "direct_call_reject",
        (payload: { friendshipId: string }) => {
          if (!mounted) return;
          setDirectCall((prev) => {
            if (prev.friendshipId !== payload?.friendshipId) return prev;
            return {
              status: "idle",
              friendshipId: null,
              callType: "AUDIO",
              isInitiator: false,
              peer: null,
              notice: "Call declined.",
            };
          });
        }
      );

      socket.on("direct_call_end", (payload: { friendshipId: string }) => {
        if (!mounted) return;
        setDirectCall((prev) => {
          if (prev.friendshipId !== payload?.friendshipId) return prev;
          return {
            status: "idle",
            friendshipId: null,
            callType: "AUDIO",
            isInitiator: false,
            peer: null,
            notice: "Call ended.",
          };
        });
      });

      socket.on(
        "direct_call_unavailable",
        (payload: { friendshipId: string; reason?: string }) => {
          if (!mounted) return;
          setDirectCall((prev) => {
            if (prev.friendshipId !== payload?.friendshipId) return prev;
            return {
              status: "idle",
              friendshipId: null,
              callType: "AUDIO",
              isInitiator: false,
              peer: null,
              notice: payload.reason || "Friend is unavailable right now.",
            };
          });
        }
      );
    }

    void connectSocket();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (socketRef.current && session?.access_token) {
        socketRef.current.auth = { token: session.access_token };
        if (!socketRef.current.connected) {
          socketRef.current.connect();
        }
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocketInstance(null);
    };
  }, [supabase]);

  const joinQueue = useCallback(
    (
      scope: MatchScope,
      crossCollegeRegion: CrossCollegeRegion,
      modality: MatchModality = "audio"
    ) => {
      if (!socketRef.current?.connected) {
        setConnectionError(
          "Matchmaking server is offline. Start the server on port 4000 and retry."
        );
        return;
      }
      setConnectionError(null);
      setPartnerLeftReason(null);
      setQueueState("searching");
      socketRef.current.emit("join_queue", {
        scope,
        crossCollegeRegion,
        modality,
      });
    },
    []
  );

  const cancelQueue = useCallback(() => {
    socketRef.current?.emit("cancel_queue");
    setQueueState("idle");
  }, []);

  const sendMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    const roomId = activeRoomRef.current?.roomId;
    if (!trimmed || !roomId || !socketRef.current?.connected) return;
    socketRef.current.emit("chat_message", { roomId, text: trimmed });
  }, []);

  const sendFriendRequest = useCallback(() => {
    const room = activeRoomRef.current;
    if (!room || !socketRef.current?.connected) return;
    socketRef.current.emit("send_friend_request", {
      roomId: room.roomId,
      targetUserId: room.partner.id,
    });
  }, []);

  const acceptFriendRequest = useCallback(
    (params: { friendshipId?: string; requesterId?: string }) => {
      if (!socketRef.current?.connected) return false;
      socketRef.current.emit("accept_friend_request", params);
      return true;
    },
    []
  );

  const skipMatch = useCallback(
    (
      scope: MatchScope,
      crossCollegeRegion: CrossCollegeRegion,
      modality: MatchModality = "audio"
    ) => {
      if (!socketRef.current?.connected) return;
      setActiveRoom(null);
      setMessages([]);
      setPartnerLeftReason(null);
      setRoomFriendState("none");
      setIncomingRoomFriendshipId(null);
      setQueueState("searching");
      socketRef.current.emit("skip_match", {
        scope,
        crossCollegeRegion,
        modality,
      });
    },
    []
  );

  const leaveRoom = useCallback(() => {
    socketRef.current?.emit("leave_room");
    setActiveRoom(null);
    setMessages([]);
    setPartnerLeftReason(null);
    setRoomFriendState("none");
    setIncomingRoomFriendshipId(null);
    setQueueState("idle");
  }, []);

  const startDirectCall = useCallback(
    (
      friendshipId: string,
      targetUserId: string,
      callType: DirectCallType,
      peer: DirectCallPeer
    ) => {
      if (!socketRef.current?.connected) {
        setDirectCall((prev) => ({
          ...prev,
          notice: "Socket server is offline. Unable to place call.",
        }));
        return;
      }

      setDirectCall({
        status: "outgoing_ringing",
        friendshipId,
        callType,
        isInitiator: true,
        peer,
        notice: null,
      });

      socketRef.current.emit("direct_call_invite", {
        friendshipId,
        targetUserId,
        callType,
      });
    },
    []
  );

  const acceptDirectCall = useCallback((friendshipId: string) => {
    if (!socketRef.current?.connected) return;
    socketRef.current.emit("direct_call_accept", { friendshipId });
  }, []);

  const rejectDirectCall = useCallback((friendshipId: string) => {
    socketRef.current?.emit("direct_call_reject", { friendshipId });
    setDirectCall({
      status: "idle",
      friendshipId: null,
      callType: "AUDIO",
      isInitiator: false,
      peer: null,
      notice: null,
    });
  }, []);

  const endDirectCall = useCallback((friendshipId: string) => {
    socketRef.current?.emit("direct_call_end", { friendshipId });
    setDirectCall({
      status: "idle",
      friendshipId: null,
      callType: "AUDIO",
      isInitiator: false,
      peer: null,
      notice: null,
    });
  }, []);

  const clearDirectCallNotice = useCallback(() => {
    setDirectCall((prev) => ({ ...prev, notice: null }));
  }, []);

  return {
    socket: socketInstance,
    isConnected,
    connectionError,
    onlineCount,
    onlineUserIds,
    runtimeSettings,
    queueState,
    activeRoom,
    messages,
    partnerLeftReason,
    roomFriendState,
    incomingRoomFriendshipId,
    directCall,
    joinQueue,
    cancelQueue,
    sendMessage,
    sendFriendRequest,
    acceptFriendRequest,
    skipMatch,
    leaveRoom,
    startDirectCall,
    acceptDirectCall,
    rejectDirectCall,
    endDirectCall,
    clearDirectCallNotice,
  };
}
