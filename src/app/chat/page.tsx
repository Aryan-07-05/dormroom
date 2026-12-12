import { getAuthenticatedLobbyContext } from "@/lib/lobby-data";
import { ChatLayout } from "@/components/chat/ChatLayout";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const ctx = await getAuthenticatedLobbyContext();

  return (
    <ChatLayout
      profile={ctx.profile}
      friendships={ctx.friendships}
      onlineCount={ctx.globalOnlineCount}
    />
  );
}
