import { Suspense } from "react";
import { redirect } from "next/navigation";
import { MemberShell } from "@/components/member-shell";
import { PageFallback } from "@/components/page-fallback";
import { SetupNeeded } from "@/components/setup-needed";
import { ConfigError, getViewer, latestLivMessage } from "@/lib/queries";

export default function MemberLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PageFallback />}>
      <MemberFrame>{children}</MemberFrame>
    </Suspense>
  );
}

async function MemberFrame({ children }: { children: React.ReactNode }) {
  let viewer;
  try {
    viewer = await getViewer();
  } catch (error) {
    if (error instanceof ConfigError) return <SetupNeeded />;
    throw error;
  }
  if (!viewer) redirect("/login");
  if (!viewer.acknowledged) redirect("/acknowledge");
  const notice = await latestLivMessage(viewer);
  return (
    <MemberShell viewer={viewer} notice={notice}>
      {children}
    </MemberShell>
  );
}
