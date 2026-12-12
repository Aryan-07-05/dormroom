import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient as createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  AdminLiveRoomSummary,
  AppRuntimeSettings,
  UserRole,
} from "@/types/database";

export interface AdminActorProfile {
  id: string;
  email: string | null;
  full_name: string;
  username: string;
  role: UserRole;
  is_banned: boolean;
  suspended_until: string | null;
}

export type RequireAdminResult =
  | {
      ok: true;
      admin: AdminActorProfile;
      supabaseAdmin: SupabaseClient;
    }
  | {
      ok: false;
      status: 401 | 403;
      error: string;
    };

export const DEFAULT_RUNTIME_SETTINGS: AppRuntimeSettings = {
  id: 1,
  open_lounge_enabled: true,
  student_lounge_enabled: true,
  video_unlock_enabled: true,
};

export function getAdminSupabaseClient(): SupabaseClient {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY or SUPABASE_URL in server environment."
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function isUserRestricted(profile: {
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

export async function requireAdmin(
  request?: Request
): Promise<RequireAdminResult> {
  const supabaseAdmin = getAdminSupabaseClient();

  let userId: string | null = null;

  const authHeader = request?.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const {
        data: { user },
        error,
      } = await supabaseAdmin.auth.getUser(token);
      if (!error && user) {
        userId = user.id;
      }
    }
  }

  if (!userId) {
    const serverClient = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await serverClient.auth.getUser();
    if (!error && user) {
      userId = user.id;
    }
  }

  if (!userId) {
    return {
      ok: false,
      status: 401,
      error: "Authentication required.",
    };
  }

  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles")
    .select(
      "id, email, full_name, username, role, is_banned, suspended_until"
    )
    .eq("id", userId)
    .maybeSingle();

  if (profileError || !profile) {
    return {
      ok: false,
      status: 403,
      error: "Admin privileges required.",
    };
  }

  if (profile.role !== "ADMIN" || isUserRestricted(profile)) {
    return {
      ok: false,
      status: 403,
      error: "Admin privileges required.",
    };
  }

  return {
    ok: true,
    admin: profile as AdminActorProfile,
    supabaseAdmin,
  };
}

export async function logAdminAction(params: {
  actorId: string;
  action: string;
  targetId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown>;
  supabaseAdmin?: SupabaseClient;
}): Promise<void> {
  const client = params.supabaseAdmin ?? getAdminSupabaseClient();
  await client.from("admin_audit_logs").insert({
    actor_id: params.actorId,
    action: params.action,
    target_id: params.targetId ?? null,
    reason: params.reason ?? null,
    metadata: params.metadata ?? {},
  });
}

export async function fetchRuntimeSettings(
  supabaseAdmin?: SupabaseClient
): Promise<AppRuntimeSettings> {
  const client = supabaseAdmin ?? getAdminSupabaseClient();
  const { data } = await client
    .from("app_runtime_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (data) {
    return data as AppRuntimeSettings;
  }

  const { data: seeded } = await client
    .from("app_runtime_settings")
    .upsert(DEFAULT_RUNTIME_SETTINGS, { onConflict: "id" })
    .select("*")
    .single();

  return (seeded as AppRuntimeSettings) ?? DEFAULT_RUNTIME_SETTINGS;
}

export type MatchmakingAdminActionPayload =
  | { action: "list_rooms" }
  | { action: "kick_user"; userId: string; reason?: string }
  | { action: "close_room"; roomId: string; reason?: string }
  | {
      action: "sync_settings";
      settings: {
        open_lounge_enabled: boolean;
        student_lounge_enabled: boolean;
        video_unlock_enabled: boolean;
      };
    };

export interface MatchmakingAdminActionResponse {
  ok: boolean;
  rooms?: AdminLiveRoomSummary[];
  onlineCount?: number;
  settings?: AppRuntimeSettings;
  error?: string;
}

export async function callMatchmakingAdminAction(
  payload: MatchmakingAdminActionPayload
): Promise<MatchmakingAdminActionResponse> {
  const serverUrl = (
    process.env.MATCHMAKING_SERVER_URL ||
    process.env.NEXT_PUBLIC_SOCKET_URL ||
    ""
  ).replace(/\/+$/, "");
  const secret = process.env.ADMIN_INTERNAL_SECRET;

  if (!serverUrl || !secret) {
    return {
      ok: false,
      error:
        "MATCHMAKING_SERVER_URL or ADMIN_INTERNAL_SECRET is not configured.",
    };
  }

  try {
    const response = await fetch(`${serverUrl}/internal/admin/action`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-internal-secret": secret,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });

    const json = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      rooms?: AdminLiveRoomSummary[];
      onlineCount?: number;
      settings?: AppRuntimeSettings;
      error?: string;
    };

    if (!response.ok) {
      return {
        ok: false,
        error: json.error || `Socket server returned HTTP ${response.status}.`,
      };
    }

    return {
      ok: Boolean(json.ok ?? true),
      rooms: json.rooms,
      onlineCount: json.onlineCount,
      settings: json.settings,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not reach matchmaking server.",
    };
  }
}
