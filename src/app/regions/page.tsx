import { scannedPlots } from "@/server/scanned-plots";
import { currentWorkSession } from "@/server/work-access";
import { RegionFrame } from "@/features/regions/frame";
import { RegionPicker } from "@/features/regions/picker";
export const dynamic = "force-dynamic";
export default async function Page() {
  const session = await currentWorkSession();
  return (
    <RegionFrame>
      <RegionPicker
        surveyed={session ? await scannedPlots(session.user.id) : []}
        applicant={session?.user.id}
        authenticated={Boolean(session)}
      />
    </RegionFrame>
  );
}
