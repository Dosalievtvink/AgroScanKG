import { RequestView } from "@/features/regions/requests";
import { ownRequests } from "@/server/own-requests";
import { RegionFrame } from "@/features/regions/frame";

export default async function Requests() {
  const rows = await ownRequests();
  return (
    <RegionFrame>
      <RequestView rows={rows} />
    </RegionFrame>
  );
}
