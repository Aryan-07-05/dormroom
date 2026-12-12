export type AccountType = "STUDENT" | "OPEN_GUEST";

export type UserRole = "USER" | "ADMIN";

export type VibeIntent =
  | "Friends & Hangouts"
  | "Study & Projects"
  | "Open to Dating";

export type MatchScope = "MY_CAMPUS" | "CROSS_COLLEGE" | "OPEN_LOUNGE";

export type MatchModality = "audio" | "text";

export type CrossCollegeRegion = "CITY" | "GLOBAL";

export interface Profile {
  id: string;
  email: string | null;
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
  major?: string | null;
  academic_year?: string | null;
  bio?: string | null;
  campus_or_dorm?: string | null;
  graduation_year: number | null;
  interests: string[];
  target_year?: string | null;
  dorm_preference?: string | null;
  open_topics?: string | null;
  vibe_intent: VibeIntent | null;
  github_handle?: string | null;
  spotify_handle?: string | null;
  is_verified: boolean;
  is_online?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface AppRuntimeSettings {
  id: number;
  open_lounge_enabled: boolean;
  student_lounge_enabled: boolean;
  video_unlock_enabled: boolean;
  updated_at?: string;
}

export type ReportStatus = "OPEN" | "RESOLVED" | "DISMISSED";

export interface AdminReportRecord {
  id: string;
  reporter_id: string;
  reported_id: string;
  reason: string;
  status: ReportStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  resolution_note: string | null;
  created_at: string;
  reporter?: {
    id: string;
    full_name: string;
    username: string;
    email: string | null;
  } | null;
  reported?: {
    id: string;
    full_name: string;
    username: string;
    email: string | null;
    is_banned: boolean;
    suspended_until: string | null;
    account_type: AccountType;
  } | null;
}

export interface AdminAuditLogRecord {
  id: string;
  actor_id: string;
  action: string;
  target_id: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  actor?: {
    id: string;
    full_name: string;
    username: string;
    email: string | null;
  } | null;
}

export interface AdminLiveRoomSummary {
  roomId: string;
  queueType: "open_lounge" | "student";
  userAId: string;
  userBId: string;
  userAName: string;
  userBName: string;
  videoUnlocked: boolean;
  createdAt: number;
}

export type FriendshipStatus = "PENDING" | "ACCEPTED" | "DECLINED";

export interface FriendPeerSummary {
  id: string;
  full_name: string;
  username: string;
  account_type: AccountType;
  university_name: string | null;
  city: string;
  vibe_intent: VibeIntent | null;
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
  vibe_intent: VibeIntent | null;
  is_verified: boolean;
}

export interface MatchFoundPayload {
  roomId: string;
  isInitiator: boolean;
  modality?: MatchModality;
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

export interface GroupChatSummary {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  created_at: string;
  member_count: number;
  role: "OWNER" | "MEMBER";
}

export interface GroupChatMessageRecord {
  id: string;
  group_id: string;
  sender_id: string | null;
  body: string;
  created_at: string;
  sender?: {
    id: string;
    full_name: string;
    username: string;
    account_type: AccountType;
    university_name: string | null;
    is_verified: boolean;
  } | null;
}

export interface CampusEventAttendee {
  user_id: string;
  full_name: string;
  created_at: string;
}

export interface CampusEventRecord {
  id: string;
  title: string;
  host_label: string | null;
  description: string | null;
  location: string | null;
  category: string;
  starts_at: string;
  max_spots: number | null;
  created_by: string | null;
  created_at: string;
  attendees: CampusEventAttendee[];
  has_rsvped: boolean;
}
