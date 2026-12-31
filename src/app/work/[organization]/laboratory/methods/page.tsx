import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import {
  canManageLabMethods,
  canReadMeasurements,
  sampleTypes,
  type SampleType,
} from "@/domain";
import {
  WorkMethodForm,
  WorkMethodStatusForm,
} from "@/features/work/method-forms";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession, workMembershipRole } from "@/server/work-access";
import { materialLabel } from "@/server/work-laboratory";
import type { MethodProfile } from "@/server/work-method-profiles";

const pageSize = 30;
const filtersSchema = z.object({
  material: z.union([z.literal(""), z.enum(sampleTypes)]).default(""),
  status: z.enum(["active", "archived"]).default("active"),
  q: z.string().trim().max(160).default(""),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});

export default async function MethodCatalog({
  params,
  searchParams,
}: {
  params: Promise<{ organization: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireWorkSession();
  const [{ organization }, search] = await Promise.all([params, searchParams]);
  const filters = filtersSchema.safeParse(search);
  if (!z.uuid().safeParse(organization).success || !filters.success) notFound();
  const { material, status, q, page } = filters.data;
  const data = await withTransaction(async (db) => {
    const role = await workMembershipRole(db, organization, user.id);
    if (!role || !canReadMeasurements(role, "received")) return null;
    const { rows } = await db.query<MethodProfile & { material: SampleType }>(
      `SELECT id,material,analyte,unit,method,reference FROM agroscan.lab_method_profiles
       WHERE organization_id=$1 AND ($2::text='' OR material=$2)
         AND (archived_at IS NOT NULL)=$3 AND ($4::text='' OR strpos(lower(concat_ws(' ',analyte,unit,method,reference)),lower($4)) > 0)
       ORDER BY material,analyte,method,unit,id LIMIT $5 OFFSET $6`,
      [
        organization,
        material,
        status === "archived",
        q,
        pageSize + 1,
        (page - 1) * pageSize,
      ],
    );
    return { rows, edit: canManageLabMethods(role) };
  });
  if (!data) notFound();
  const lab = `/work/${organization}/laboratory`;
  const pageUrl = (target: number) =>
    `${lab}/methods?${new URLSearchParams({ material, status, q, page: String(target) })}`;
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={lab}>Рабочая лаборатория</Link>
      </header>
      <h1>Показатели и методики</h1>
      <div className={styles.records}>
        <section
          className={`panel ${styles.recordsPanel}`}
          aria-label="Справочник методик"
        >
          <h2>Справочник лаборатории</h2>
          <form
            method="get"
            className={styles.form}
            aria-label="Фильтры справочника"
          >
            <label>
              Поиск по справочнику
              <input name="q" defaultValue={q} maxLength={160} type="search" />
            </label>
            <div className={styles.formColumns}>
              <label>
                Материал
                <select name="material" defaultValue={material}>
                  <option value="">Все материалы</option>
                  {sampleTypes.map((option) => (
                    <option value={option} key={option}>
                      {materialLabel[option]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Статус
                <select name="status" defaultValue={status}>
                  <option value="active">Действующие</option>
                  <option value="archived">Архивные</option>
                </select>
              </label>
            </div>
            <button type="submit" className="button button-secondary">
              Найти
            </button>
          </form>
          {data.rows.length === 0 ? (
            <p>Методики по выбранным условиям не найдены.</p>
          ) : (
            <ul>
              {data.rows.slice(0, pageSize).map((row) => (
                <li key={row.id}>
                  <strong>
                    {row.analyte} · {row.unit}
                  </strong>
                  <small>
                    {materialLabel[row.material]} · {row.method}
                  </small>
                  {row.reference && <small>{row.reference}</small>}
                  {data.edit && (
                    <WorkMethodStatusForm
                      organization={organization}
                      profile={row.id}
                      archived={status === "archived"}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {(page > 1 || data.rows.length > pageSize) && (
            <nav className={styles.header} aria-label="Страницы справочника">
              {page > 1 && (
                <Link href={pageUrl(page - 1)}>Предыдущая страница</Link>
              )}
              {data.rows.length > pageSize && (
                <Link href={pageUrl(page + 1)}>Следующая страница</Link>
              )}
            </nav>
          )}
        </section>
        {data.edit && (
          <section className={`panel ${styles.recordsPanel}`}>
            <h2>Новая методика</h2>
            <WorkMethodForm organization={organization} />
          </section>
        )}
      </div>
    </main>
  );
}
