import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { can, canCreateFieldReports } from "@/domain";
import { WorkBoundaryForm } from "@/features/work/boundary-form";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession, workMembershipRole } from "@/server/work-access";
import { labDate } from "@/server/work-laboratory";

type FieldRow = {
  name: string;
  code: string;
  farm: string;
  area: string | null;
  measured_area: number | null;
  boundary: string | null;
  boundary_version: number;
};
const hectares = new Intl.NumberFormat("ru-KG", { maximumFractionDigits: 4 });

export default async function WorkField({
  params,
  searchParams,
}: {
  params: Promise<{ organization: string; field: string }>;
  searchParams: Promise<{ draw?: string | string[] }>;
}) {
  const { user } = await requireWorkSession();
  const [{ organization, field }, { draw }] = await Promise.all([
    params,
    searchParams,
  ]);
  if (
    !z.uuid().safeParse(organization).success ||
    !z.uuid().safeParse(field).success
  )
    notFound();
  const data = await withTransaction(async (db) => {
    const role = await workMembershipRole(db, organization, user.id);
    if (!role || !can(role, "fields", "read")) return null;
    const {
      rows: [row],
    } = await db.query<FieldRow>(
      `SELECT f.name,f.code,a.name AS farm,f.area_ha::text AS area,
        ST_Area(f.boundary::geography)/10000 AS measured_area,ST_AsGeoJSON(f.boundary,15) AS boundary,f.boundary_version
       FROM agroscan.fields f JOIN agroscan.farms a ON a.organization_id=f.organization_id AND a.id=f.farm_id
       WHERE f.organization_id=$1 AND f.id=$2`,
      [organization, field],
    );
    if (!row) return null;
    const { rows: history } = await db.query<{
      version: number;
      actor_name: string;
      created_at: Date;
      area: number;
    }>(
      `SELECT version,actor_name,created_at,ST_Area(boundary::geography)/10000 AS area
       FROM agroscan.field_boundary_versions WHERE organization_id=$1 AND field_id=$2 ORDER BY version DESC`,
      [organization, field],
    );
    return {
      row,
      history,
      canEdit: can(role, "fields", "update"),
      canReport: canCreateFieldReports(role),
    };
  });
  if (!data) notFound();

  const base = `/work/${organization}`;
  const { row, history, canEdit } = data;
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={base}>Рабочие реестры</Link>
        <Link href={`${base}/gis`}>GIS-карта</Link>
        {data.canReport && (
          <>
            <Link href={`${base}/reports/fields?field=${field}`}>
              Отчёт по полю
            </Link>
            <Link href={`${base}/reports/fields?field=${field}&kind=passport`}>
              Паспорт поля
            </Link>
          </>
        )}
      </header>
      <div>
        <h1>{row.name}</h1>
        <p>
          {row.code} · {row.farm}
        </p>
      </div>
      <section className={`panel ${styles.recordsPanel}`}>
        <h2>Граница поля</h2>
        {row.area && (
          <p>Площадь в реестре {hectares.format(Number(row.area))} га</p>
        )}
        {row.measured_area === null ? (
          <p>Контур пока не задан.</p>
        ) : (
          <p>Площадь по контуру {hectares.format(row.measured_area)} га</p>
        )}
        {canEdit && (
          <WorkBoundaryForm
            organization={organization}
            field={field}
            version={row.boundary_version}
            initial={row.boundary ?? ""}
            draw={draw === "1"}
          />
        )}
      </section>
      {history.length > 0 && (
        <section
          className={`panel ${styles.recordsPanel}`}
          aria-label="История контуров"
        >
          <h2>История контуров</h2>
          <ul>
            {history.map((revision) => (
              <li key={revision.version}>
                <strong>
                  Версия {revision.version} · {hectares.format(revision.area)}{" "}
                  га
                </strong>
                <small>
                  {revision.actor_name} · {labDate(revision.created_at)}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
