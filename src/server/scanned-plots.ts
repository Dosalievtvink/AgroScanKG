import "server-only";
import { postgres } from "./database";
export async function scannedPlots(subject: string) {
  const { rows } = await postgres().query<{
    id: string;
    code: string;
    name: string;
    area: number;
    region: string;
    district: string;
    village_id: string;
    village_name: string;
    lon: number|null;
    lat: number|null;
  }>(
    `SELECT f.id,f.code,f.name,f.area_ha::float8 AS area,r.region,r.district,r.village_id,r.village_name,
 ST_X(r.location) AS lon,ST_Y(r.location) AS lat FROM agroscan.analysis_requests r
 JOIN agroscan.fields f ON f.organization_id=r.organization_id AND f.id=r.field_id
 WHERE r.subject=$1 AND r.cancellation IS NULL AND EXISTS(SELECT 1 FROM agroscan.samples s JOIN agroscan.measurements m ON m.organization_id=s.organization_id AND m.sample_id=s.id AND m.withdrawn_at IS NULL
 WHERE s.organization_id=f.organization_id AND s.field_id=f.id AND s.control_kind IS NULL AND s.status<>'rejected') ORDER BY f.name,f.id`,
    [subject],
  );
  return rows;
}
export type ScannedPlot = Awaited<ReturnType<typeof scannedPlots>>[number];
