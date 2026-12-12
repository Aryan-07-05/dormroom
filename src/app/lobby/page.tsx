import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type {
  AppRuntimeSettings,
  FriendPeerSummary,
  FriendshipRecord,
  Profile,
} from "@/types/database";
import { LobbyDashboard } from "@/components/lobby/LobbyDashboard";

interface RawFriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED";
  created_at: string;
}

export default async function LobbyPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  const { data: profileData } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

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

  const hasLobbyAccess =
    profileData.is_verified || profileData.account_type === "OPEN_GUEST";

  if (!hasLobbyAccess) {
    redirect("/");
  }

  const profile = profileData as Profile;

  const { data: settingsRow } = await supabase
    .from("app_runtime_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  const initialRuntimeSettings: AppRuntimeSettings = settingsRow
    ? (settingsRow as AppRuntimeSettings)
    : {
        id: 1,
        open_lounge_enabled: true,
        student_lounge_enabled: true,
        video_unlock_enabled: true,
      };

  // Fetch friendships involving this student
  const { data: rawFriendships } = await supabase
    .from("friendships")
    .select("id, requester_id, addressee_id, status, created_at")
    .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
    .in("status", ["PENDING", "ACCEPTED"])
    .order("created_at", { ascending: false });

  const friendshipRows = (rawFriendships ?? []) as RawFriendshipRow[];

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

  const hydratedFriendships: FriendshipRecord[] = friendshipRows
    .map((row) => {
      const peerId =
        row.requester_id === user.id ? row.addressee_id : row.requester_id;
      const peer = peerMap.get(peerId);
      if (!peer) return null;
      return {
        ...row,
        peer,
      };
    })
    .filter((item): item is FriendshipRecord => item !== null);

  // Live online counts for Campus vs Global scopes
  const [{ count: campusCount }, { count: globalCount }] = await Promise.all([
    profile.university_name
      ? supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("is_verified", true)
          .eq("is_online", true)
          .eq("university_name", profile.university_name)
      : Promise.resolve({ count: 0 }),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .or("is_verified.eq.true,account_type.eq.OPEN_GUEST")
      .eq("is_online", true),
  ]);

  return (
    <LobbyDashboard
      profile={profile}
      initialFriendships={hydratedFriendships}
      campusOnlineCount={Math.max(1, campusCount ?? 1)}
      globalOnlineCount={Math.max(1, globalCount ?? 1)}
      initialRuntimeSettings={initialRuntimeSettings}
    />
  );
}
