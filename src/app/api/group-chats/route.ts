import { NextResponse } from "next/server";
import {
  generateInviteCode,
  listUserGroupChats,
  requireActiveGroupUser,
} from "@/lib/group-chats-server";

interface CreateGroupChatBody {
  name?: string;
  friendIds?: string[];
}

export async function GET() {
  const auth = await requireActiveGroupUser();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const groupChats = await listUserGroupChats(auth.db, auth.userId);
  return NextResponse.json({ groupChats });
}

export async function POST(request: Request) {
  const auth = await requireActiveGroupUser();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: CreateGroupChatBody;
  try {
    body = (await request.json()) as CreateGroupChatBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 60) {
    return NextResponse.json(
      { error: "Group chat name must be between 2 and 60 characters." },
      { status: 400 }
    );
  }

  const requestedFriendIds = Array.isArray(body.friendIds)
    ? Array.from(
        new Set(
          body.friendIds.filter(
            (id): id is string =>
              typeof id === "string" && id.trim().length > 0 && id !== auth.userId
          )
        )
      )
    : [];

  // Validate that all invited peers are ACCEPTED friends of the creator
  let validatedFriendIds: string[] = [];
  if (requestedFriendIds.length > 0) {
    const { data: friendships, error: friendErr } = await auth.db
      .from("friendships")
      .select("requester_id, addressee_id")
      .eq("status", "ACCEPTED")
      .or(`requester_id.eq.${auth.userId},addressee_id.eq.${auth.userId}`);

    if (friendErr) {
      return NextResponse.json(
        { error: "Unable to verify friend list." },
        { status: 500 }
      );
    }

    const acceptedSet = new Set<string>();
    for (const row of friendships ?? []) {
      const peerId =
        row.requester_id === auth.userId ? row.addressee_id : row.requester_id;
      acceptedSet.add(peerId as string);
    }

    const unauthorized = requestedFriendIds.filter((id) => !acceptedSet.has(id));
    if (unauthorized.length > 0) {
      return NextResponse.json(
        {
          error:
            "Only accepted friends can be added directly during group creation. Share the invite link for others.",
        },
        { status: 403 }
      );
    }
    validatedFriendIds = requestedFriendIds;
  }

  // Insert group chat retrying up to 4 times on rare invite_code collisions
  let createdGroup: {
    id: string;
    name: string;
    invite_code: string;
    created_by: string;
    created_at: string;
  } | null = null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const inviteCode = generateInviteCode(8);
    const { data, error } = await auth.db
      .from("group_chats")
      .insert({
        name,
        invite_code: inviteCode,
        created_by: auth.userId,
      })
      .select("id, name, invite_code, created_by, created_at")
      .single();

    if (!error && data) {
      createdGroup = data;
      break;
    }

    if (error && error.code !== "23505") {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  if (!createdGroup) {
    return NextResponse.json(
      { error: "Could not allocate a unique invite code. Please retry." },
      { status: 500 }
    );
  }

  const memberRows = [
    {
      group_id: createdGroup.id,
      user_id: auth.userId,
      role: "OWNER",
    },
    ...validatedFriendIds.map((friendId) => ({
      group_id: createdGroup.id,
      user_id: friendId,
      role: "MEMBER",
    })),
  ];

  const { error: memberError } = await auth.db
    .from("group_chat_members")
    .insert(memberRows);

  if (memberError) {
    return NextResponse.json({ error: memberError.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      groupChat: {
        ...createdGroup,
        member_count: memberRows.length,
        role: "OWNER" as const,
      },
    },
    { status: 201 }
  );
}
