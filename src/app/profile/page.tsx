import { redirect } from "next/navigation";
import { ProfileStudio } from "@/components/profile/ProfileStudio";
import { createClient } from "@/lib/supabase/server";
import type {
  FriendPeerSummary,
  FriendshipRecord,
  FriendshipStatus,
  Profile,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  const normalizedEmail = user.email ? user.email.toLowerCase() : null;

  let { data: profileData } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profileData) {
    const defaultUsername = `user_${user.id.slice(0, 8)}`;
    const defaultFullName =
      typeof user.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name.trim()
        ? user.user_metadata.full_name.trim()
        : user.email?.split("@")[0] ?? "DormRoom User";

    const { data: inserted } = await supabase
      .from("profiles")
      .upsert(
        {
          id: user.id,
          email: normalizedEmail,
          full_name: defaultFullName,
          username: defaultUsername,
          account_type: "OPEN_GUEST",
          city: "",
          country: "",
          interests: [],
          is_verified: false,
        },
        { onConflict: "id" }
      )
      .select("*")
      .maybeSingle();

    profileData = inserted;
  } else if (normalizedEmail && profileData.email !== normalizedEmail) {
    const { data: synced } = await supabase
      .from("profiles")
      .update({ email: normalizedEmail })
      .eq("id", user.id)
      .select("*")
      .maybeSingle();
    if (synced) {
      profileData = synced;
    }
  }

  if (!profileData) {
    redirect("/onboarding");
  }

  const isRestricted = Boolean(
    profileData.is_banned ||
      (profileData.suspended_until &&
        Date.parse(profileData.suspended_until) > Date.now())
  );

  if (isRestricted) {
    redirect("/?error=account_restricted");
  }

  const profile = profileData as Profile;

  const { data: rawFriendships } = await supabase
    .from("friendships")
    .select("id, requester_id, addressee_id, status, created_at")
    .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
    .eq("status", "ACCEPTED")
    .order("created_at", { ascending: false });

  const friendshipRows = (rawFriendships ?? []) as Array<{
    id: string;
    requester_id: string;
    addressee_id: string;
    status: FriendshipStatus;
    created_at: string;
  }>;

  const peerIds = Array.from(
    new Set(
      friendshipRows.map((row) =>
        row.requester_id === user.id ? row.addressee_id : row.requester_id
      )
    )
  );

  let peerMap = new Map<string, FriendPeerSummary>();
  if (peerIds.length > 0) {
    const { data: peers } = await supabase
      .from("profiles")
      .select(
        "id, full_name, username, account_type, university_name, city, vibe_intent, is_verified, is_online"
      )
      .in("id", peerIds);

    if (peers) {
      peerMap = new Map(
        (peers as FriendPeerSummary[]).map((peer) => [peer.id, peer])
      );
    }
  }

  const friendships: FriendshipRecord[] = friendshipRows
    .map((row) => {
      const peerId =
        row.requester_id === user.id ? row.addressee_id : row.requester_id;
      const peer = peerMap.get(peerId);
      if (!peer) return null;
      return { ...row, peer };
    })
    .filter((item): item is FriendshipRecord => item !== null);

  const { count: globalCount } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("is_online", true);

  return (
    <ProfileStudio
      initialProfile={profile}
      authEmail={normalizedEmail}
      friendships={friendships}
      initialOnlineCount={globalCount ?? 1}
    />
  );
}
