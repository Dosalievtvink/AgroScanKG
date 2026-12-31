import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { canReadQualityReviews } from "@/domain";
import {
  canWriteWorkQualityLog,
  workControlLabel,
  workInstrumentEvents,
  workInstrumentEventLabel,
  workStatusLabel,
  type WorkControlKind,
  type WorkSampleStatus,
} from "@/domain/work-quality";
import {
  WorkInstrumentEventForm,
  WorkInstrumentForm,
} from "@/features/work/quality-log-forms";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { labDate, workLabRole } from "@/server/work-laboratory";
import {
  workInstrumentHistory,
  workInstruments,
} from "@/server/work-quality-operations";

const historyPageSize = 50;
type QualitySample = {
  id: string;
  code: string;
  status: WorkSampleStatus;
  control_kind: WorkControlKind | null;
  open_deviation: boolean;
};

export default async function WorkQuality({
  params,
  searchParams,
}: {
  params: Promise<{ organization: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { user } = await requireWorkSession();
  const [{ organization }, { page }] = await Promise.all([
    params,
    searchParams,
  ]);
  const pageNumber = page === undefined ? 1 : Number(page);
  if (
    !z.uuid().safeParse(organization).success ||
    Array.isArray(page) ||
    !Number.isSafeInteger(pageNumber) ||
    pageNumber < 1 ||
    pageNumber > 100_000
  )
    notFound();
  const data = await withTransaction(async (db) => {
    const role = await workLabRole(db, organization, user.id);
    if (!role || !canReadQualityReviews(role)) return null;
    const { rows: samples } = await db.query<QualitySample>(
      `SELECT s.id,s.code,s.status,s.control_kind,EXISTS (SELECT 1 FROM agroscan.lab_method_deviations d
          WHERE d.organization_id=s.organization_id AND d.sample_id=s.id AND d.resolved_at IS NULL) AS open_deviation
       FROM agroscan.samples s WHERE s.organization_id=$1 AND (s.status='quality-review' OR s.control_kind IS NOT NULL
          OR EXISTS (SELECT 1 FROM agroscan.lab_method_deviations d WHERE d.organization_id=s.organization_id
            AND d.sample_id=s.id AND d.resolved_at IS NULL))
       ORDER BY CASE WHEN s.status='quality-review' THEN 0 ELSE 1 END,s.collected_at DESC,s.id LIMIT 150`,
      [organization],
    );
    const instruments = await workInstruments(db, organization);
    const history = await workInstrumentHistory(
      db,
      organization,
      (pageNumber - 1) * historyPageSize,
      historyPageSize + 1,
    );
    return { role, samples, instruments, history };
  });
  if (!data) notFound();
  const base = `/work/${organization}/laboratory`;
  const canWrite = canWriteWorkQualityLog(data.role);

  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={base}>Рабочая лаборатория</Link>
      </header>
      <h1>Контроль качества лаборатории</h1>
      <div className={styles.records}>
        <section className={`panel ${styles.recordsPanel}`}>
          <h2>Проверки и контрольные пробы</h2>
          {data.samples.length === 0 ? (
            <p>Проб на проверке и контрольных проб пока нет.</p>
          ) : (
            <ul>
              {data.samples.map((sample) => (
                <li key={sample.id}>
                  <Link
                    className={styles.recordLink}
                    href={`${base}/${sample.id}`}
                  >
                    {sample.code}
                  </Link>
                  <small>
                    {[
                      workStatusLabel[sample.status],
                      sample.control_kind &&
                        workControlLabel[sample.control_kind],
                      sample.open_deviation && "Открытое отклонение",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </li>
              ))}
            </ul>
          )}
          {data.samples.length === 150 && (
            <small>
              Показаны 150 проб. Остальные доступны в реестре лаборатории.
            </small>
          )}
        </section>
        <section className={`panel ${styles.recordsPanel}`}>
          <h2>Приборы</h2>
          {data.instruments.length === 0 ? (
            <p>Приборы пока не зарегистрированы.</p>
          ) : (
            <ul>
              {data.instruments.map(({ id, code, name, serial_number }) => (
                <li key={id}>
                  <strong>
                    {code} · {name}
                  </strong>
                  {serial_number && <small>{serial_number}</small>}
                </li>
              ))}
            </ul>
          )}
          {canWrite && <WorkInstrumentForm organization={organization} />}
        </section>
      </div>
      {canWrite && data.instruments.length > 0 && (
        <div className={styles.records}>
          {workInstrumentEvents.map((kind) => (
            <section key={kind} className={`panel ${styles.recordsPanel}`}>
              <h2>{workInstrumentEventLabel[kind]}</h2>
              <WorkInstrumentEventForm
                organization={organization}
                kind={kind}
                instruments={data.instruments}
              />
            </section>
          ))}
        </div>
      )}
      <section className={`panel ${styles.recordsPanel}`}>
        <h2>Журнал калибровок и обслуживания</h2>
        {data.history.length === 0 ? (
          <p>На этой странице записей нет.</p>
        ) : (
          <ul>
            {data.history.slice(0, historyPageSize).map((entry) => (
              <li key={entry.id}>
                <strong>
                  {entry.code} · {workInstrumentEventLabel[entry.kind]}
                </strong>
                <small>
                  {labDate(entry.performed_at)} · {entry.actor_name}
                </small>
                {entry.outcome && (
                  <small>
                    {entry.outcome === "pass"
                      ? "Годен"
                      : "Не прошёл калибровку"}
                  </small>
                )}
                <p>{entry.details}</p>
              </li>
            ))}
          </ul>
        )}
        {(pageNumber > 1 || data.history.length > historyPageSize) && (
          <nav className={styles.header} aria-label="Страницы журнала">
            {pageNumber > 1 && (
              <Link href={`${base}/quality?page=${pageNumber - 1}`}>
                Предыдущая страница
              </Link>
            )}
            {data.history.length > historyPageSize && (
              <Link href={`${base}/quality?page=${pageNumber + 1}`}>
                Следующая страница
              </Link>
            )}
          </nav>
        )}
      </section>
    </main>
  );
}
