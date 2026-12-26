import { FeedbackThread } from "@/components/feedback-thread";
import { MarkLivRead } from "@/components/message-notice";
import { getViewer, listOwnMessages } from "@/lib/queries";

export const metadata = { title: "Feedback" };

export default async function FeedbackPage() {
  const viewer = await getViewer();
  if (!viewer) return null;
  const messages = await listOwnMessages(viewer);
  const latestLiv = [...messages].reverse().find((message) => message.from === "liv");
  return (
    <>
      <MarkLivRead userId={viewer.id} messageId={latestLiv?.id ?? null} />
      <FeedbackThread userId={viewer.id} messages={messages} />
    </>
  );
}
