import { AccountPanel } from "@/components/account-panel";
import { getViewer } from "@/lib/queries";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const viewer = await getViewer();
  if (!viewer) return null;
  return <AccountPanel viewer={viewer} />;
}
