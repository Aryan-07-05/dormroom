export type AccountType = "STUDENT" | "OPEN_GUEST";

export type VibeIntent =
  | "Friends & Hangouts"
  | "Study & Projects"
  | "Open to Dating";

export type MatchScope = "MY_CAMPUS" | "CROSS_COLLEGE" | "OPEN_LOUNGE";

export type CrossCollegeRegion = "CITY" | "GLOBAL";

export interface Profile {
  id: string;
  email: string | null;
  full_name: string;
  username: string;
  account_type: AccountType;
  university_name: string | null;
  university_domain: string | null;
  city: string;
  country: string;
  major_or_stream: string | null;
  graduation_year: number | null;
  interests: string[];
  vibe_intent: VibeIntent;
  is_verified: boolean;
  is_online?: boolean;
  created_at?: string;
  updated_at?: string;
}

export type FriendshipStatus = "PENDING" | "ACCEPTED" | "DECLINED";

export interface FriendPeerSummary {
  id: string;
  full_name: string;
  username: string;
  account_type: AccountType;
  university_name: string | null;
  city: string;
  vibe_intent: VibeIntent;
  is_verified: boolean;
  is_online: boolean;
}

export interface FriendshipRecord {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  peer: FriendPeerSummary;
}

export interface MatchPartner {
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

export interface MatchFoundPayload {
  roomId: string;
  isInitiator: boolean;
  partner: MatchPartner;
}

export interface RoomChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export type VaultMediaType = "IMAGE" | "VIDEO";

export interface VaultMessage {
  id: string;
  friendship_id: string;
  sender_id: string;
  content: string | null;
  media_url: string | null;
  media_type: VaultMediaType | null;
  created_at: string;
}

export type DirectCallType = "AUDIO" | "VIDEO";

export interface DirectCallPeer {
  id: string;
  full_name: string;
  username: string;
  account_type: AccountType;
  university_name: string | null;
  is_verified: boolean;
}

export interface PendingFallbackSubmission {
  universityName: string;
  city: string;
  country: string;
  contactEmail: string;
  fileName: string;
  previewDataUrl: string;
  submittedAt: string;
  is_verified: false;
}
