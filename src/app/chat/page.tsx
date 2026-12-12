import { getAuthenticatedLobbyContext } from "@/lib/lobby-data";
import { ChatLayout } from "@/components/chat/ChatLayout";

export const dynamic = "force-dynamic";

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string; invite?: string }>;
}) {
  const [ctx, resolvedParams] = await Promise.all([
    getAuthenticatedLobbyContext(),
    searchParams,
  ]);

  return (
    <ChatLayout
      profile={ctx.profile}
      friendships={ctx.friendships}
      onlineCount={ctx.globalOnlineCount}
      initialRuntimeSettings={ctx.runtimeSettings}
      initialGroupId={resolvedParams?.group ?? null}
      initialInviteCode={resolvedParams?.invite ?? null}
    />
  );
}
