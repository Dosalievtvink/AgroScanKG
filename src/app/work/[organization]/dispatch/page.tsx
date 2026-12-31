import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireWorkSession } from "@/server/work-access";
import { withTransaction } from "@/server/database";
import { districtName, regionById } from "@/features/regions/catalog";
import { DispatchTable } from "@/features/regions/dispatch";
import { dispatchRoles } from "@/domain/dispatch";
import { dispatchQueue } from "@/server/regional-intake";
import styles from "@/features/work/work.module.css";
export default async function Dispatch({
  params,
  searchParams,
}: {
  params: Promise<{ organization: string }>;
  searchParams: Promise<{ region?: string; page?: string }>;
}) {
  const { user } = await requireWorkSession();
  const { organization } = await params;
  const query = await searchParams;
  if (
    !z.uuid().safeParse(organization).success ||
    (query.region && !regionById(query.region))
  )
    notFound();
  const page = Math.max(
    0,
    Math.min(100000, Number.parseInt(query.page ?? "0", 10) || 0),
  );
  const data = await withTransaction(async (db) => {
    const member = await db.query(
      "SELECT 1 FROM agroscan.memberships WHERE organization_id=$1 AND identity_subject=$2 AND role=ANY($3::text[]) FOR SHARE",
      [organization, user.id, dispatchRoles.filter(role=>role !== "field-specialist")],
    );
    if (!member.rowCount) return null;
    const queue = await dispatchQueue(db, organization);
    const items = query.region
      ? (
          await db.query<{
            id: string;
            name: string;
            district: string;
            village_name: string;
            phone: string;
            lat: number;
            lon: number;
          }>(
            `SELECT f.id,f.name,r.district,r.village_name,r.phone,ST_Y(r.location) AS lat,ST_X(r.location) AS lon
 FROM agroscan.analysis_requests r JOIN agroscan.fields f ON r.organization_id=f.organization_id AND r.field_id=f.id
 WHERE r.organization_id=$1 AND r.region=$2 AND NOT EXISTS(SELECT 1 FROM agroscan.samples s WHERE s.organization_id=r.organization_id AND s.field_id=r.field_id AND s.control_kind IS NULL AND s.status<>'rejected')
 ORDER BY r.created_at,r.field_id LIMIT 51 OFFSET $3`,
            [organization, query.region, page * 50],
          )
        ).rows
      : [];
    return { queue, items };
  });
  if (!data) notFound();
  return (
    <main className={styles.work}>
      <Link href={`/work/${organization}/laboratory`}>← Лаборатория</Link>
      <DispatchTable rows={data.queue} organization={organization} />
      {query.region && (
        <section className="panel region-panel">
          <h2>{regionById(query.region)?.[1]}</h2>
          {data.items.slice(0, 50).map((item) => (
            <p key={item.id}>
              <Link href={`/work/${organization}/fields/${item.id}`}>
                {item.name}
              </Link>{" "}
              · {districtName(item.district, "ru")} · {item.village_name} ·{" "}
              <a href={`tel:${item.phone.replace(/[^\d+]/g, "")}`}>
                {item.phone}
              </a>{" "}
              · {item.lat.toFixed(5)}, {item.lon.toFixed(5)}
            </p>
          ))}
          {page > 0 && (
            <Link href={`?region=${query.region}&page=${page - 1}`}>
              ← Назад{" "}
            </Link>
          )}
          {data.items.length > 50 && (
            <Link href={`?region=${query.region}&page=${page + 1}`}>
              Далее →
            </Link>
          )}
        </section>
      )}
    </main>
  );
}
