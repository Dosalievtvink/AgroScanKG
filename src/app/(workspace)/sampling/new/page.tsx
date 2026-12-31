import { RecordsPage } from "@/features/records/records-page";
import { readCoordinate } from "@/features/gis/work-geometry";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ field?: string; lat?: string; lng?: string }>;
}) {
  const { field, lat, lng } = await searchParams;
  const position =
    typeof lat === "string" && typeof lng === "string"
      ? readCoordinate(`${lat},${lng}`)
      : null;
  const samplingPoint =
    typeof field === "string" && position
      ? { field, longitude: String(position[0]), latitude: String(position[1]) }
      : undefined;
  return <RecordsPage kind="samples" openNew samplingPoint={samplingPoint} />;
}
