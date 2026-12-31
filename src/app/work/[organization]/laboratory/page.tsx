import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import {
  can,
  canImportMeasurements,
  canReadFieldReports,
  canReadMeasurements,
  canReadQualityReviews,
  sampleTypes,
  type SampleType,
} from "@/domain";
import { WorkLabForm } from "@/features/work/laboratory-forms";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { canDispatch } from "@/domain/dispatch";
import { dispatchQueue } from "@/server/regional-intake";
import { DispatchTable } from "@/features/regions/dispatch";
import { labDate, materialLabel, workLabRole } from "@/server/work-laboratory";
import { workStatusLabel, type WorkSampleStatus } from "@/domain/work-quality";

export const dynamic = "force-dynamic";

type SampleRow = {
  id: string;
  code: string;
  material: SampleType;
  collected_at: Date;
  field: string;
  status: WorkSampleStatus;
};

export default async function WorkLaboratory({
  params,
  searchParams,
}: {
  params: Promise<{ organization: string }>;
  searchParams: Promise<{ material?: string | string[] }>;
}) {
  const session = await requireWorkSession();
  const [{ organization }, { material: filter }] = await Promise.all([
    params,
    searchParams,
  ]);
  const material = z.enum(sampleTypes).optional().safeParse(filter);
  if (!z.uuid().safeParse(organization).success || !material.success)
    notFound();
  const data = await withTransaction(async (db) => {
    const role = await workLabRole(db, organization, session.user.id);
    if (!role) return null;
    const { rows: samples } = await db.query<SampleRow>(
      `SELECT s.id,s.code,s.material,s.collected_at,s.status,f.name AS field
      FROM agroscan.samples s JOIN agroscan.fields f ON f.organization_id=s.organization_id AND f.id=s.field_id
      WHERE s.organization_id=$1 AND ($2::text IS NULL OR s.material=$2) ORDER BY s.collected_at DESC,s.id LIMIT 250`,
      [organization, material.data ?? null],
    );
    const fields = can(role, "samples", "create")
      ? (
          await db.query<{ id: string; name: string; code: string }>(
            "SELECT id,name,code FROM agroscan.fields WHERE organization_id=$1 ORDER BY name,id",
            [organization],
          )
        ).rows
      : [];
    return {
      role,
      samples,
      fields,
      dispatch: canDispatch(role)
        ? await dispatchQueue(db, organization)
        : null,
    };
  });
  if (!data) notFound();
  const base = "/work/" + organization;
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={base}>К рабочим реестрам</Link>
        {canReadFieldReports(data.role) && (
          <Link href={`${base}/reports`}>Отчёты</Link>
        )}
        {canReadQualityReviews(data.role) && (
          <Link href={`${base}/laboratory/quality`}>Контроль качества</Link>
        )}
        {canReadMeasurements(data.role, "received") && (
          <Link href={`${base}/laboratory/methods`}>Показатели и методики</Link>
        )}
        {canImportMeasurements(data.role) && (
          <Link href={`${base}/laboratory/import`}>Импорт результатов</Link>
        )}
      </header>
      <div>
        <h1>Рабочая лаборатория</h1>
        <p>Регистрация, приёмка и измерения · PostgreSQL</p>
      </div>
      {data.dispatch && (
        <DispatchTable rows={data.dispatch} organization={organization} />
      )}
      <nav className={styles.materialFilters} aria-label="Материал пробы">
        <Link
          className="button button-secondary"
          href={`${base}/laboratory`}
          aria-current={material.data === undefined ? "page" : undefined}
        >
          Все материалы
        </Link>
        {sampleTypes.map((option) => (
          <Link
            className="button button-secondary"
            key={option}
            href={`${base}/laboratory?material=${option}`}
            aria-current={material.data === option ? "page" : undefined}
          >
            {materialLabel[option]}
          </Link>
        ))}
      </nav>
      <div className={styles.records}>
        <section className={"panel " + styles.recordsPanel}>
          <h2>Пробы</h2>
          {data.samples.length ? (
            <ul>
              {data.samples.map(
                ({ id, code, material, collected_at, field, status }) => (
                  <li key={id}>
                    <Link
                      className={styles.recordLink}
                      href={base + "/laboratory/" + id}
                    >
                      {code}
                    </Link>
                    <small>
                      {[
                        field,
                        materialLabel[material],
                        labDate(collected_at),
                        workStatusLabel[status],
                      ].join(" · ")}
                    </small>
                  </li>
                ),
              )}
            </ul>
          ) : (
            <p>
              {material.data
                ? "Проб этого материала пока нет."
                : "Проб пока нет."}
            </p>
          )}
          {data.samples.length === 250 && (
            <small>Показаны 250 последних проб.</small>
          )}
        </section>
        {can(data.role, "samples", "create") && (
          <section className={"panel " + styles.recordsPanel}>
            <h2>Новая проба</h2>
            {data.fields.length === 0 && (
              <p>Добавьте поле в рабочих реестрах.</p>
            )}
            <WorkLabForm
              organization={organization}
              kind="sample"
              fields={data.fields}
              initialMaterial={material.data}
            />
          </section>
        )}
      </div>
    </main>
  );
}
