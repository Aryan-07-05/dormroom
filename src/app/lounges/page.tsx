import { getAuthenticatedLobbyContext } from "@/lib/lobby-data";
import { LoungeDirectory } from "@/components/lounges/LoungeDirectory";

export const dynamic = "force-dynamic";

export default async function LoungesPage() {
  const ctx = await getAuthenticatedLobbyContext();

  return (
    <LoungeDirectory
      profile={ctx.profile}
      onlineCount={ctx.globalOnlineCount}
    />
  );
}
