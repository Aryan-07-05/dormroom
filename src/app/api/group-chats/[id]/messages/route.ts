import { NextResponse } from "next/server";
import { requireActiveGroupUser } from "@/lib/group-chats-server";
import type { GroupChatMessageRecord } from "@/types/database";

const MAX_MESSAGE_LENGTH = 1000;

interface PostMessageBody {
  body?: string;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveGroupUser();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: groupId } = await context.params;
  if (!groupId) {
    return NextResponse.json({ error: "Group ID is required." }, { status: 400 });
  }

  const { data: membership } = await auth.db
    .from("group_chat_members")
    .select("role")
    .eq("group_id", groupId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json(
      { error: "You must be a member of this group chat to read messages." },
      { status: 403 }
    );
  }

  const [{ data: memberRows }, { data: rows, error }] = await Promise.all([
    auth.db
      .from("group_chat_members")
      .select("user_id, role")
      .eq("group_id", groupId),
    auth.db
      .from("group_chat_messages")
      .select("id, group_id, sender_id, body, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: true })
      .limit(100),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const profileIds = Array.from(
    new Set([
      ...(memberRows ?? [])
        .map((m) => m.user_id as string | null)
        .filter((id): id is string => Boolean(id)),
      ...(rows ?? [])
        .map((r) => r.sender_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ])
  );

  let profileMap = new Map<
    string,
    NonNullable<GroupChatMessageRecord["sender"]> & { is_online?: boolean }
  >();

  if (profileIds.length > 0) {
    const { data: profiles } = await auth.db
      .from("profiles")
      .select(
        "id, full_name, username, account_type, university_name, is_verified, is_online"
      )
      .in("id", profileIds);

    if (profiles) {
      profileMap = new Map(
        profiles.map((p) => [
          p.id as string,
          p as NonNullable<GroupChatMessageRecord["sender"]> & {
            is_online?: boolean;
          },
        ])
      );
    }
  }

  const messages: GroupChatMessageRecord[] = (rows ?? []).map((row) => ({
    id: row.id as string,
    group_id: row.group_id as string,
    sender_id: (row.sender_id as string | null) ?? null,
    body: row.body as string,
    created_at: row.created_at as string,
    sender: row.sender_id ? profileMap.get(row.sender_id as string) ?? null : null,
  }));

  const members = (memberRows ?? [])
    .map((m) => {
      const p = profileMap.get(m.user_id as string);
      if (!p) return null;
      return {
        id: p.id,
        full_name: p.full_name,
        username: p.username,
        account_type: p.account_type,
        university_name: p.university_name,
        is_verified: p.is_verified,
        is_online: Boolean(p.is_online),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return NextResponse.json({ messages, members });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveGroupUser();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: groupId } = await context.params;
  if (!groupId) {
    return NextResponse.json({ error: "Group ID is required." }, { status: 400 });
  }

  const { data: membership } = await auth.db
    .from("group_chat_members")
    .select("role")
    .eq("group_id", groupId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json(
      { error: "You must be a member of this group chat to send messages." },
      { status: 403 }
    );
  }

  let payload: PostMessageBody;
  try {
    payload = (await request.json()) as PostMessageBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const bodyText = typeof payload.body === "string" ? payload.body.trim() : "";
  if (bodyText.length === 0 || bodyText.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      {
        error: `Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
      },
      { status: 400 }
    );
  }

  const { data: inserted, error: insertError } = await auth.db
    .from("group_chat_messages")
    .insert({
      group_id: groupId,
      sender_id: auth.userId,
      body: bodyText,
    })
    .select("id, group_id, sender_id, body, created_at")
    .single();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: insertError?.message || "Failed to send message." },
      { status: 500 }
    );
  }

  const { data: senderProfile } = await auth.db
    .from("profiles")
    .select("id, full_name, username, account_type, university_name, is_verified")
    .eq("id", auth.userId)
    .maybeSingle();

  const message: GroupChatMessageRecord = {
    id: inserted.id as string,
    group_id: inserted.group_id as string,
    sender_id: (inserted.sender_id as string | null) ?? auth.userId,
    body: inserted.body as string,
    created_at: inserted.created_at as string,
    sender:
      (senderProfile as GroupChatMessageRecord["sender"]) ?? null,
  };

  return NextResponse.json({ message }, { status: 201 });
}
