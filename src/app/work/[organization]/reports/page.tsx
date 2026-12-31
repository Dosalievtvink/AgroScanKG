import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { labDate, materialLabel } from "@/server/work-laboratory";
import {
  listWorkReports,
  workReportNumber,
  workReportRole,
} from "@/server/work-reports";

const pageSize = 50;

export default async function WorkReports({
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
    !Number.isInteger(pageNumber) ||
    pageNumber < 1 ||
    pageNumber > 100_000
  )
    notFound();

  const reports = await withTransaction(async (db) => {
    if (!(await workReportRole(db, organization, user.id))) return null;
    return listWorkReports(
      db,
      organization,
      (pageNumber - 1) * pageSize,
      pageSize + 1,
    );
  });
  if (!reports) notFound();

  const work = `/work/${organization}`;
  const base = `${work}/reports`;
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={work}>Рабочие реестры</Link>
        <Link href={`${work}/laboratory`}>Лаборатория</Link>
      </header>
      <h1>Лабораторные отчёты</h1>
      <div>
        <Link className="button button-secondary" href={`${base}/fields`}>
          Отчёты по полям
        </Link>
      </div>
      <section
        className={`panel ${styles.recordsPanel}`}
        aria-label="История отчётов"
      >
        {reports.length > 0 ? (
          <ul>
            {reports
              .slice(0, pageSize)
              .map(({ id, context, version, created_at, current }) => (
                <li key={id}>
                  <Link className={styles.recordLink} href={`${base}/${id}`}>
                    {workReportNumber(context.code, version)}
                  </Link>
                  <small>
                    {context.field} · {materialLabel[context.material]} ·{" "}
                    {labDate(created_at)} ·{" "}
                    {current ? "Актуальная версия" : "Архивная версия"}
                  </small>
                </li>
              ))}
          </ul>
        ) : (
          <p>
            {pageNumber === 1
              ? "Отчёты появятся после формирования в карточках утверждённых проб."
              : "На этой странице нет отчётов."}
          </p>
        )}
        {(pageNumber > 1 || reports.length > pageSize) && (
          <nav className={styles.header} aria-label="Страницы отчётов">
            {pageNumber > 1 && (
              <Link href={`${base}?page=${pageNumber - 1}`}>
                Предыдущая страница
              </Link>
            )}
            {reports.length > pageSize && (
              <Link href={`${base}?page=${pageNumber + 1}`}>
                Следующая страница
              </Link>
            )}
          </nav>
        )}
      </section>
    </main>
  );
}
