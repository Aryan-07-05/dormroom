import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabaseClient, isUserRestricted } from "@/lib/admin-auth";
import { createClient as createServerSupabaseClient } from "@/lib/supabase/server";
import type { GroupChatSummary } from "@/types/database";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type RequireUserResult =
  | {
      ok: true;
      userId: string;
      db: SupabaseClient;
    }
  | {
      ok: false;
      status: 401 | 403 | 503;
      error: string;
    };

export async function requireActiveGroupUser(): Promise<RequireUserResult> {
  const serverClient = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await serverClient.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      status: 401,
      error: "Please sign in to access group chats.",
    };
  }

  let db: SupabaseClient;
  try {
    db = getAdminSupabaseClient();
  } catch {
    // Fall back to authenticated user client if service role key is not configured
    db = serverClient;
  }

  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("id, is_banned, suspended_until, is_verified, account_type")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return {
      ok: false,
      status: 403,
      error: "Complete your profile onboarding before using group chats.",
    };
  }

  if (isUserRestricted(profile)) {
    return {
      ok: false,
      status: 403,
      error: "Your account is currently suspended or banned.",
    };
  }

  const hasAccess =
    Boolean(profile.is_verified) || profile.account_type === "OPEN_GUEST";

  if (!hasAccess) {
    return {
      ok: false,
      status: 403,
      error: "Account verification or Open Lounge access is required.",
    };
  }

  return {
    ok: true,
    userId: user.id,
    db,
  };
}

export function generateInviteCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export function parseInviteCodeInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";

  if (trimmed.includes("://") || trimmed.includes("?") || trimmed.includes("/")) {
    try {
      const normalizedUrl = trimmed.startsWith("http")
        ? trimmed
        : `https://dormroom.local/${trimmed.replace(/^\/+/, "")}`;
      const parsed = new URL(normalizedUrl);
      const fromQuery =
        parsed.searchParams.get("invite") ||
        parsed.searchParams.get("code") ||
        parsed.searchParams.get("join");
      if (fromQuery) {
        return fromQuery.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
      }
      const segments = parsed.pathname.split("/").filter(Boolean);
      if (segments.length > 0) {
        return segments[segments.length - 1]
          .replace(/[^a-zA-Z0-9]/g, "")
          .toUpperCase();
      }
    } catch {
      // Fall through to plain code cleanup
    }
  }

  return trimmed.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export async function listUserGroupChats(
  db: SupabaseClient,
  userId: string
): Promise<GroupChatSummary[]> {
  const { data: memberships, error: memError } = await db
    .from("group_chat_members")
    .select("group_id, role, joined_at")
    .eq("user_id", userId)
    .order("joined_at", { ascending: false });

  if (memError || !memberships || memberships.length === 0) {
    return [];
  }

  const groupIds = memberships.map((m) => m.group_id as string);
  const roleMap = new Map<string, "OWNER" | "MEMBER">(
    memberships.map((m) => [
      m.group_id as string,
      m.role === "OWNER" ? "OWNER" : "MEMBER",
    ])
  );

  const [{ data: groups }, { data: allMembers }] = await Promise.all([
    db
      .from("group_chats")
      .select("id, name, invite_code, created_by, created_at")
      .in("id", groupIds),
    db.from("group_chat_members").select("group_id").in("group_id", groupIds),
  ]);

  const countMap = new Map<string, number>();
  for (const row of allMembers ?? []) {
    const gid = row.group_id as string;
    countMap.set(gid, (countMap.get(gid) ?? 0) + 1);
  }

  const groupMap = new Map(
    (groups ?? []).map((g) => [g.id as string, g])
  );

  const summaries: GroupChatSummary[] = [];
  for (const gid of groupIds) {
    const group = groupMap.get(gid);
    if (!group) continue;
    summaries.push({
      id: group.id as string,
      name: group.name as string,
      invite_code: group.invite_code as string,
      created_by: group.created_by as string,
      created_at: group.created_at as string,
      member_count: countMap.get(gid) ?? 1,
      role: roleMap.get(gid) ?? "MEMBER",
    });
  }

  return summaries;
}
