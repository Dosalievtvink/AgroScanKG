import { currentWorkSession } from "@/server/work-access";
import { scannedPlots } from "@/server/scanned-plots";
import { RegionFrame } from "@/features/regions/frame";
import { PersonalFields } from "@/features/regions/personal-fields";
export default async function Page() {
  const session = await currentWorkSession();
  return (
    <RegionFrame>
      <PersonalFields
        authenticated={Boolean(session)}
        rows={session ? await scannedPlots(session.user.id) : []}
      />
    </RegionFrame>
  );
}
