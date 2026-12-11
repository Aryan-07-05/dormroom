export type MatchScope = "MY_CAMPUS" | "CROSS_COLLEGE";

export type CrossCollegeRegion = "CITY" | "GLOBAL";

export type VibeIntent =
  | "Friends & Hangouts"
  | "Study & Projects"
  | "Open to Dating";

export interface AuthenticatedProfile {
  id: string;
  full_name: string;
  username: string;
  university_name: string;
  university_domain: string | null;
  city: string;
  country: string;
  major_or_stream: string;
  interests: string[];
  vibe_intent: VibeIntent;
  is_verified: boolean;
}

export interface PartnerPayload {
  id: string;
  full_name: string;
  username: string;
  university_name: string;
  city: string;
  major_or_stream: string;
  interests: string[];
  vibe_intent: VibeIntent;
}

export interface JoinQueuePayload {
  scope: MatchScope;
  crossCollegeRegion?: CrossCollegeRegion;
}

export interface QueuedUser {
  socketId: string;
  profile: AuthenticatedProfile;
  scope: MatchScope;
  crossCollegeRegion: CrossCollegeRegion;
  joinedAt: number;
  lastPartnerId?: string;
}

export interface ActiveRoom {
  roomId: string;
  userAId: string;
  userBId: string;
  socketAId: string;
  socketBId: string;
  profileA: AuthenticatedProfile;
  profileB: AuthenticatedProfile;
  createdAt: number;
  videoUnlockRequestedBy: Set<string>;
  videoUnlocked: boolean;
}

export type DirectCallType = "AUDIO" | "VIDEO";

export interface DirectCallSession {
  friendshipId: string;
  callerId: string;
  calleeId: string;
  callType: DirectCallType;
  status: "ringing" | "active";
  createdAt: number;
}
