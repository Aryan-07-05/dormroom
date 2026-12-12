import { ProfileStudio } from "@/components/profile/ProfileStudio";
import { getAuthenticatedLobbyContext } from "@/lib/lobby-data";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { profile, friendships, globalOnlineCount } =
    await getAuthenticatedLobbyContext();

  return (
    <ProfileStudio
      initialProfile={profile}
      friendships={friendships}
      initialOnlineCount={globalOnlineCount}
    />
  );
}
