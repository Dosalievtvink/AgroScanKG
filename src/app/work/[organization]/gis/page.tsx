import type { MultiPolygon, Point } from "geojson";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { can, canReadFieldReports } from "@/domain";
import type { SampleType } from "@/domain";
import type { FarmFeatures } from "@/features/gis/geometry";
import { WorkMap } from "@/features/work/map";
import styles from "@/features/work/work.module.css";
import mapStyles from "@/features/work/map.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession, workMembershipRole } from "@/server/work-access";

const mapLimit = 300;

export default async function WorkGis({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { user } = await requireWorkSession();
  const { organization } = await params;
  if (!z.uuid().safeParse(organization).success) notFound();
  const data = await withTransaction(async (db) => {
    const role = await workMembershipRole(db, organization, user.id);
    if (!role || !can(role, "fields", "read")) return null;
    const { rows: fields } = await db.query<{
      id: string;
      code: string;
      geometry: MultiPolygon;
      name: string;
      farm: string;
      area: number;
      longitude: number;
      latitude: number;
    }>(
      `SELECT f.id,f.code,f.name,a.name AS farm,ST_AsGeoJSON(f.boundary,15)::jsonb AS geometry,
         ST_Area(f.boundary::geography)/10000 AS area,ST_X(ST_PointOnSurface(f.boundary)) AS longitude,
         ST_Y(ST_PointOnSurface(f.boundary)) AS latitude FROM agroscan.fields f JOIN agroscan.farms a
       ON a.organization_id=f.organization_id AND a.id=f.farm_id
       WHERE f.organization_id=$1 AND f.boundary IS NOT NULL ORDER BY f.code,f.id LIMIT $2`,
      [organization, mapLimit + 1],
    );
    const samples = can(role, "samples", "read")
      ? (
          await db.query<{
            id: string;
            code: string;
            geometry: Point;
            approved: boolean;
            material: SampleType;
            collected_at: Date;
            field: string;
            farm: string;
          }>(
            `SELECT s.id,s.code,ST_AsGeoJSON(s.location,15)::jsonb AS geometry,(s.status='approved') AS approved,
               s.material,s.collected_at,f.name AS field,a.name AS farm FROM agroscan.samples s
             JOIN agroscan.fields f ON f.organization_id=s.organization_id AND f.id=s.field_id
             JOIN agroscan.farms a ON a.organization_id=f.organization_id AND a.id=f.farm_id
             WHERE s.organization_id=$1 AND s.location IS NOT NULL AND s.control_kind IS NULL
             ORDER BY s.collected_at DESC,s.id LIMIT $2`,
            [organization, mapLimit + 1],
          )
        ).rows
      : [];
    const features: FarmFeatures["features"] = [
      ...fields
        .slice(0, mapLimit)
        .map(
          ({ id, code, geometry, name, farm, area, longitude, latitude }) => ({
            type: "Feature" as const,
            geometry,
            properties: {
              kind: "field" as const,
              id,
              code,
              name,
              farm,
              areaHa: area,
              longitude,
              latitude,
            },
          }),
        ),
      ...samples
        .slice(0, mapLimit)
        .map(
          ({
            id,
            code,
            geometry,
            approved,
            material,
            collected_at,
            farm,
            field,
          }) => ({
            type: "Feature" as const,
            geometry,
            properties: {
              kind:
                approved && canReadFieldReports(role)
                  ? ("approved-sample" as const)
                  : ("sample" as const),
              id,
              code,
              material,
              observedAt: collected_at.toISOString(),
              farm,
              field,
              longitude: geometry.coordinates[0],
              latitude: geometry.coordinates[1],
            },
          }),
        ),
    ];
    return {
      features,
      readResults: canReadFieldReports(role),
      editFields: can(role, "fields", "update"),
      limited: fields.length > mapLimit || samples.length > mapLimit,
    };
  });
  if (!data) notFound();

  return (
    <main className={`${styles.work} ${mapStyles.page}`}>
      <header className={styles.header}>
        <Brand />
        <Link href={`/work/${organization}`}>Рабочие реестры</Link>
        {data.readResults && (
          <Link href={`/work/${organization}/analytics`}>Аналитика</Link>
        )}
      </header>
      <div className={mapStyles.heading}>
        <h1>Рабочая GIS-карта</h1>
        {data.limited && <p>Показано до {mapLimit} объектов каждого слоя.</p>}
      </div>
      <WorkMap
        organization={organization}
        actorId={user.id}
        features={data.features}
        readResults={data.readResults}
        editFields={data.editFields}
      />
    </main>
  );
}
