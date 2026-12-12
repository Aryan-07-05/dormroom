export type AccountType = "STUDENT" | "OPEN_GUEST";

export type UserRole = "USER" | "ADMIN";

export type MatchScope = "MY_CAMPUS" | "CROSS_COLLEGE" | "OPEN_LOUNGE";

export type MatchModality = "audio" | "text";

export type CrossCollegeRegion = "CITY" | "GLOBAL";

export type VibeIntent =
  | "Friends & Hangouts"
  | "Study & Projects"
  | "Open to Dating";

export interface RuntimeSettings {
  open_lounge_enabled: boolean;
  student_lounge_enabled: boolean;
  video_unlock_enabled: boolean;
}

export interface AuthenticatedProfile {
  id: string;
  full_name: string;
  username: string;
  account_type: AccountType;
  role?: UserRole;
  is_banned?: boolean;
  suspended_until?: string | null;
  university_name: string | null;
  university_domain: string | null;
  city: string;
  country: string;
  major_or_stream: string | null;
  interests: string[];
  vibe_intent: VibeIntent;
  is_verified: boolean;
}

export interface PartnerPayload {
  id: string;
  full_name: string;
  username: string;
  account_type: AccountType;
  university_name: string | null;
  city: string;
  major_or_stream: string | null;
  interests: string[];
  vibe_intent: VibeIntent;
  is_verified: boolean;
}

export interface JoinQueuePayload {
  scope: MatchScope;
  crossCollegeRegion?: CrossCollegeRegion;
  modality?: MatchModality;
}

export interface QueuedUser {
  socketId: string;
  profile: AuthenticatedProfile;
  scope: MatchScope;
  crossCollegeRegion: CrossCollegeRegion;
  modality: MatchModality;
  joinedAt: number;
  lastPartnerId?: string;
}

export interface ActiveRoom {
  roomId: string;
  queueType: "open_lounge" | "student";
  modality: MatchModality;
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
