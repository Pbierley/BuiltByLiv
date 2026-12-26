import { AccountPanel } from "@/components/account-panel";
import { MarkLivRead } from "@/components/message-notice";
import { getViewer, listOwnMessages } from "@/lib/queries";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const viewer = await getViewer();
  if (!viewer) return null;
  const messages = await listOwnMessages(viewer);
  const latestLiv = [...messages].reverse().find((message) => message.from === "liv");
  return (
    <>
      <MarkLivRead userId={viewer.id} messageId={latestLiv?.id ?? null} />
      <AccountPanel viewer={viewer} messages={messages} />
    </>
  );
}
