import crypto from "node:crypto";
import type {
  ActiveRoom,
  AuthenticatedProfile,
  CrossCollegeRegion,
  DirectCallSession,
  MatchModality,
  MatchScope,
  PartnerPayload,
  QueuedUser,
} from "../types";

export interface PairedMatch {
  room: ActiveRoom;
  queuedPartnerSocketId: string;
  incomingSocketId: string;
}

export interface RoomTearDownResult {
  roomId: string;
  partnerSocketId: string;
  partnerUserId: string;
  leavingUserId: string;
}

export function toPartnerPayload(profile: AuthenticatedProfile): PartnerPayload {
  return {
    id: profile.id,
    full_name: profile.full_name,
    username: profile.username,
    account_type: profile.account_type ?? "STUDENT",
    university_name: profile.university_name,
    city: profile.city,
    major_or_stream: profile.major_or_stream,
    interests: profile.interests,
    vibe_intent: profile.vibe_intent,
    is_verified: profile.is_verified,
  };
}

function getCampusDomainKey(profile: AuthenticatedProfile): string {
  if (profile.university_domain && profile.university_domain.trim().length > 0) {
    return profile.university_domain.trim().toLowerCase();
  }
  return (profile.university_name ?? "").trim().toLowerCase();
}

export class MatchmakingManager {
  private readonly onlineSocketToUser = new Map<string, string>();
  private readonly userToSockets = new Map<string, Set<string>>();
  private readonly queue = new Map<string, QueuedUser>();
  private readonly activeRooms = new Map<string, ActiveRoom>();
  private readonly socketToRoom = new Map<string, string>();
  private readonly lastPartnerByUserId = new Map<string, string>();
  private readonly lastQueueConfigByUserId = new Map<
    string,
    {
      scope: MatchScope;
      crossCollegeRegion: CrossCollegeRegion;
      modality: MatchModality;
    }
  >();
  private readonly directCalls = new Map<string, DirectCallSession>();

  registerSocket(socketId: string, userId: string): void {
    this.onlineSocketToUser.set(socketId, userId);
    const sockets = this.userToSockets.get(userId) ?? new Set<string>();
    sockets.add(socketId);
    this.userToSockets.set(userId, sockets);
  }

  unregisterSocket(socketId: string): void {
    const userId = this.onlineSocketToUser.get(socketId);
    this.onlineSocketToUser.delete(socketId);
    this.queue.delete(socketId);

    if (userId) {
      const sockets = this.userToSockets.get(userId);
      if (sockets) {
        sockets.delete(socketId);
        if (sockets.size === 0) {
          this.userToSockets.delete(userId);
        }
      }
    }
  }

  getOnlineUserCount(): number {
    return this.userToSockets.size;
  }

  getOnlineUserIds(): string[] {
    return Array.from(this.userToSockets.keys());
  }

  setDirectCall(session: DirectCallSession): void {
    this.directCalls.set(session.friendshipId, session);
  }

  getDirectCall(friendshipId: string): DirectCallSession | undefined {
    return this.directCalls.get(friendshipId);
  }

  removeDirectCall(friendshipId: string): DirectCallSession | undefined {
    const existing = this.directCalls.get(friendshipId);
    this.directCalls.delete(friendshipId);
    return existing;
  }

  getDirectCallsForUser(userId: string): DirectCallSession[] {
    const matches: DirectCallSession[] = [];
    for (const session of this.directCalls.values()) {
      if (session.callerId === userId || session.calleeId === userId) {
        matches.push(session);
      }
    }
    return matches;
  }

  getSocketsForUser(userId: string): string[] {
    return Array.from(this.userToSockets.get(userId) ?? []);
  }

  getRoomById(roomId: string): ActiveRoom | undefined {
    return this.activeRooms.get(roomId);
  }

  getRoomForSocket(socketId: string): ActiveRoom | undefined {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return undefined;
    return this.activeRooms.get(roomId);
  }

  getLastQueueConfig(userId: string): {
    scope: MatchScope;
    crossCollegeRegion: CrossCollegeRegion;
    modality: MatchModality;
  } {
    return (
      this.lastQueueConfigByUserId.get(userId) ?? {
        scope: "MY_CAMPUS",
        crossCollegeRegion: "GLOBAL",
        modality: "audio",
      }
    );
  }

  removeFromQueue(socketId: string): void {
    this.queue.delete(socketId);
  }

  clearLastPartner(userId: string): void {
    this.lastPartnerByUserId.delete(userId);
  }

  private canMatch(candidate: QueuedUser, incoming: QueuedUser): boolean {
    if (candidate.profile.id === incoming.profile.id) {
      return false;
    }

    if (
      candidate.lastPartnerId === incoming.profile.id ||
      incoming.lastPartnerId === candidate.profile.id
    ) {
      return false;
    }

    if (candidate.scope !== incoming.scope) {
      return false;
    }

    if (candidate.modality !== incoming.modality) {
      return false;
    }

    if (incoming.scope === "OPEN_LOUNGE") {
      return true;
    }

    const candidateIsVerifiedStudent =
      candidate.profile.is_verified &&
      candidate.profile.account_type !== "OPEN_GUEST";
    const incomingIsVerifiedStudent =
      incoming.profile.is_verified &&
      incoming.profile.account_type !== "OPEN_GUEST";

    if (!candidateIsVerifiedStudent || !incomingIsVerifiedStudent) {
      return false;
    }

    const domainA = getCampusDomainKey(candidate.profile);
    const domainB = getCampusDomainKey(incoming.profile);

    if (incoming.scope === "MY_CAMPUS") {
      return domainA.length > 0 && domainA === domainB;
    }

    // CROSS_COLLEGE: require distinct university domains
    if (domainA === domainB) {
      return false;
    }

    // If either peer requested CITY matching, enforce matching city
    if (
      candidate.crossCollegeRegion === "CITY" ||
      incoming.crossCollegeRegion === "CITY"
    ) {
      const cityA = candidate.profile.city.trim().toLowerCase();
      const cityB = incoming.profile.city.trim().toLowerCase();
      return cityA.length > 0 && cityA === cityB;
    }

    return true;
  }

  enqueueOrMatch(
    socketId: string,
    profile: AuthenticatedProfile,
    scope: MatchScope,
    crossCollegeRegion: CrossCollegeRegion = "GLOBAL",
    modality: MatchModality = "audio"
  ): PairedMatch | null {
    // Ensure a user isn't queued twice across sockets or re-queued while in a room
    this.removeFromQueue(socketId);
    for (const [queuedSocketId, entry] of this.queue.entries()) {
      if (entry.profile.id === profile.id) {
        this.queue.delete(queuedSocketId);
      }
    }

    this.lastQueueConfigByUserId.set(profile.id, {
      scope,
      crossCollegeRegion,
      modality,
    });

    const incoming: QueuedUser = {
      socketId,
      profile,
      scope,
      crossCollegeRegion,
      modality,
      joinedAt: Date.now(),
      lastPartnerId: this.lastPartnerByUserId.get(profile.id),
    };

    // Search FIFO for the earliest compatible waiting peer
    let matchedCandidate: QueuedUser | null = null;
    for (const candidate of this.queue.values()) {
      if (this.canMatch(candidate, incoming)) {
        matchedCandidate = candidate;
        break;
      }
    }

    if (!matchedCandidate) {
      this.queue.set(socketId, incoming);
      return null;
    }

    this.queue.delete(matchedCandidate.socketId);

    // Clear skip-history for both once successfully paired with a new peer
    this.lastPartnerByUserId.delete(matchedCandidate.profile.id);
    this.lastPartnerByUserId.delete(incoming.profile.id);

    const roomId = `room_${crypto.randomUUID()}`;
    const room: ActiveRoom = {
      roomId,
      queueType: incoming.scope === "OPEN_LOUNGE" ? "open_lounge" : "student",
      modality: incoming.modality,
      userAId: matchedCandidate.profile.id,
      userBId: incoming.profile.id,
      socketAId: matchedCandidate.socketId,
      socketBId: incoming.socketId,
      profileA: matchedCandidate.profile,
      profileB: incoming.profile,
      createdAt: Date.now(),
      videoUnlockRequestedBy: new Set<string>(),
      videoUnlocked: false,
    };

    this.activeRooms.set(roomId, room);
    this.socketToRoom.set(matchedCandidate.socketId, roomId);
    this.socketToRoom.set(incoming.socketId, roomId);

    return {
      room,
      queuedPartnerSocketId: matchedCandidate.socketId,
      incomingSocketId: incoming.socketId,
    };
  }

  getPartnerSocketId(roomId: string, senderSocketId: string): string | null {
    const room = this.activeRooms.get(roomId);
    if (!room) return null;
    if (room.socketAId === senderSocketId) return room.socketBId;
    if (room.socketBId === senderSocketId) return room.socketAId;
    return null;
  }

  recordVideoUnlockRequest(
    roomId: string,
    senderSocketId: string,
    senderUserId: string
  ): {
    partnerSocketId: string;
    partnerUserId: string;
    userAId: string;
    userBId: string;
    mutual: boolean;
  } | null {
    const room = this.activeRooms.get(roomId);
    if (!room) return null;

    const isParticipant =
      room.socketAId === senderSocketId ||
      room.socketBId === senderSocketId ||
      room.userAId === senderUserId ||
      room.userBId === senderUserId;
    if (!isParticipant) return null;

    const partnerUserId =
      room.userAId === senderUserId ? room.userBId : room.userAId;
    const partnerSocketId =
      room.userAId === senderUserId ? room.socketBId : room.socketAId;

    room.videoUnlockRequestedBy.add(senderUserId);
    if (room.videoUnlockRequestedBy.size >= 2) {
      room.videoUnlocked = true;
    }

    return {
      partnerSocketId,
      partnerUserId,
      userAId: room.userAId,
      userBId: room.userBId,
      mutual: room.videoUnlocked,
    };
  }

  leaveActiveRoom(
    socketId: string,
    recordSkipPair: boolean
  ): RoomTearDownResult | null {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return null;

    const room = this.activeRooms.get(roomId);
    this.socketToRoom.delete(socketId);

    if (!room) {
      return null;
    }

    const isSocketA = room.socketAId === socketId;
    const partnerSocketId = isSocketA ? room.socketBId : room.socketAId;
    const partnerUserId = isSocketA ? room.userBId : room.userAId;
    const leavingUserId = isSocketA ? room.userAId : room.userBId;

    this.socketToRoom.delete(partnerSocketId);
    this.activeRooms.delete(roomId);

    if (recordSkipPair) {
      this.lastPartnerByUserId.set(leavingUserId, partnerUserId);
      this.lastPartnerByUserId.set(partnerUserId, leavingUserId);
    }

    return {
      roomId,
      partnerSocketId,
      partnerUserId,
      leavingUserId,
    };
  }

  listActiveRooms() {
    return Array.from(this.activeRooms.values()).map((room) => ({
      roomId: room.roomId,
      queueType: room.queueType,
      userAId: room.userAId,
      userBId: room.userBId,
      userAName: `${room.profileA.full_name} (@${room.profileA.username})`,
      userBName: `${room.profileB.full_name} (@${room.profileB.username})`,
      videoUnlocked: room.videoUnlocked,
      createdAt: room.createdAt,
    }));
  }

  closeRoomById(roomId: string): {
    roomId: string;
    socketAId: string;
    socketBId: string;
    userAId: string;
    userBId: string;
  } | null {
    const room = this.activeRooms.get(roomId);
    if (!room) return null;

    this.activeRooms.delete(roomId);
    this.socketToRoom.delete(room.socketAId);
    this.socketToRoom.delete(room.socketBId);

    return {
      roomId: room.roomId,
      socketAId: room.socketAId,
      socketBId: room.socketBId,
      userAId: room.userAId,
      userBId: room.userBId,
    };
  }
}
