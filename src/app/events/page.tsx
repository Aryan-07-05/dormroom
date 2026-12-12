import { EventsHub } from "@/components/events/EventsHub";
import { getAuthenticatedLobbyContext } from "@/lib/lobby-data";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const { profile, friendships, globalOnlineCount } =
    await getAuthenticatedLobbyContext();

  const pendingFriendCount = friendships.filter(
    (f) => f.status === "PENDING" && f.addressee_id === profile.id,
  ).length;

  return (
    <EventsHub
      profile={profile}
      initialOnlineCount={globalOnlineCount}
      pendingFriendCount={pendingFriendCount}
    />
  );
}
