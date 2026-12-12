import { getAuthenticatedLobbyContext } from "@/lib/lobby-data";
import { LobbyDashboard } from "@/components/lobby/LobbyDashboard";

export const dynamic = "force-dynamic";

export default async function LobbyPage() {
  const ctx = await getAuthenticatedLobbyContext();

  return (
    <LobbyDashboard
      profile={ctx.profile}
      initialFriendships={ctx.friendships}
      campusOnlineCount={ctx.campusOnlineCount}
      globalOnlineCount={ctx.globalOnlineCount}
      initialRuntimeSettings={ctx.runtimeSettings}
    />
  );
}
