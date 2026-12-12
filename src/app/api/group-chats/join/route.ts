import { NextResponse } from "next/server";
import {
  parseInviteCodeInput,
  requireActiveGroupUser,
} from "@/lib/group-chats-server";

interface JoinGroupBody {
  inviteCode?: string;
  invite_code?: string;
  code?: string;
}

export async function POST(request: Request) {
  const auth = await requireActiveGroupUser();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: JoinGroupBody;
  try {
    body = (await request.json()) as JoinGroupBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const rawCode = body.inviteCode ?? body.invite_code ?? body.code ?? "";
  const inviteCode = parseInviteCodeInput(rawCode);

  if (inviteCode.length < 4 || inviteCode.length > 24) {
    return NextResponse.json(
      { error: "Enter a valid invite code or group chat invite link." },
      { status: 400 }
    );
  }

  const { data: group, error: groupError } = await auth.db
    .from("group_chats")
    .select("id, name, invite_code, created_by, created_at")
    .eq("invite_code", inviteCode)
    .maybeSingle();

  if (groupError) {
    return NextResponse.json({ error: groupError.message }, { status: 500 });
  }

  if (!group) {
    return NextResponse.json(
      { error: "No group chat matched that invite code." },
      { status: 404 }
    );
  }

  const { data: existingMember } = await auth.db
    .from("group_chat_members")
    .select("role")
    .eq("group_id", group.id)
    .eq("user_id", auth.userId)
    .maybeSingle();

  const alreadyMember = Boolean(existingMember);

  if (!alreadyMember) {
    const { error: insertError } = await auth.db
      .from("group_chat_members")
      .insert({
        group_id: group.id,
        user_id: auth.userId,
        role: "MEMBER",
      });

    if (insertError && insertError.code !== "23505") {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
  }

  const { count } = await auth.db
    .from("group_chat_members")
    .select("*", { count: "exact", head: true })
    .eq("group_id", group.id);

  return NextResponse.json({
    alreadyMember,
    groupChat: {
      ...group,
      member_count: count ?? 1,
      role: existingMember?.role === "OWNER" ? "OWNER" : "MEMBER",
    },
  });
}
