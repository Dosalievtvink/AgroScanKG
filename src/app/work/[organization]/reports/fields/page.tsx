import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { canCreateFieldReports } from "@/domain";
import { fieldReportKind } from "@/domain/work-field-reports";
import { FieldReportForm } from "@/features/work/field-report-form";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import {
  listFieldReports,
  workFieldReportChoices,
  workFieldReportNumber,
} from "@/server/work-field-reports";
import { labDate } from "@/server/work-laboratory";
import { workReportRole } from "@/server/work-reports";

const filters = z.object({
  kind: fieldReportKind.default("summary"),
  field: z.union([z.uuid(), z.literal("")]).optional(),
  code: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
const pageSize = 30;

export default async function WorkFieldReports({
  params,
  searchParams,
}: {
  params: Promise<{ organization: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireWorkSession();
  const [{ organization }, query] = await Promise.all([params, searchParams]);
  const validation = filters.safeParse(query);
  if (!z.uuid().safeParse(organization).success || !validation.success)
    notFound();
  const { field, code, page, kind } = validation.data;
  const passport = kind === "passport";
  const data = await withTransaction(async (db) => {
    const role = await workReportRole(db, organization, user.id);
    if (!role) return null;
    const history = await listFieldReports(db, organization, page, pageSize);
    const choices = canCreateFieldReports(role)
      ? await workFieldReportChoices(db, organization, field, code, kind)
      : null;
    return { history, choices };
  });
  if (!data) notFound();
  const base = `/work/${organization}/reports`;
  const path = `${base}/fields`;
  const activeField = data.choices?.fields.find(({ id }) => id === field);
  const pageLink = (target: number) =>
    `${path}?${new URLSearchParams({ field: field ?? "", kind, code, page: String(target) })}`;
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={base}>Лабораторные отчёты</Link>
        <Link href={`/work/${organization}`}>Рабочие реестры</Link>
      </header>
      <h1>Отчёты по полям</h1>
      {data.choices && (
        <section
          className={`panel ${styles.recordsPanel}`}
          aria-label="Новый отчёт по полю"
        >
          <h2>{passport ? "Новый паспорт поля" : "Новый отчёт по полю"}</h2>
          <nav className={styles.header} aria-label="Тип документа">
            <Link
              href={`${path}?${new URLSearchParams({ field: field ?? "", kind: "summary" })}`}
              aria-current={passport ? undefined : "page"}
            >
              Сводный отчёт
            </Link>
            <Link
              href={`${path}?${new URLSearchParams({ field: field ?? "", kind: "passport" })}`}
              aria-current={passport ? "page" : undefined}
            >
              Паспорт поля
            </Link>
          </nav>
          <form
            action={path}
            method="get"
            className={styles.form}
            aria-label={
              passport
                ? "Выбрать поле для паспорта"
                : "Найти утверждённые пробы"
            }
          >
            <input type="hidden" name="kind" value={kind} />
            <label>
              Поле
              <select
                name="field"
                defaultValue={activeField?.id ?? ""}
                required
              >
                <option value="" disabled>
                  Выберите поле
                </option>
                {data.choices.fields.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.farm} · {item.field} · {item.fieldCode}
                  </option>
                ))}
              </select>
            </label>
            {!passport && (
              <label>
                Код пробы
                <input
                  name="code"
                  type="search"
                  defaultValue={code}
                  maxLength={120}
                />
              </label>
            )}
            <button
              className="button button-secondary"
              disabled={!data.choices.fields.length}
            >
              {passport ? "Выбрать поле" : "Найти пробы"}
            </button>
          </form>
          {activeField && (passport || data.choices.samples.length >= 2) ? (
            <>
              {data.choices.more && (
                <p>
                  Показаны 100 последних проб. Уточните выбор по коду пробы.
                </p>
              )}
              <FieldReportForm
                key={`${kind}:${field}:${code}`}
                organization={organization}
                field={activeField.id}
                kind={kind}
                samples={data.choices.samples.map(
                  ({ collected_at, ...sample }) => ({
                    ...sample,
                    collectedAt: collected_at.toISOString(),
                  }),
                )}
              />
            </>
          ) : (
            (field || !data.choices.fields.length) && (
              <p>
                {passport
                  ? "Создайте поле в рабочем реестре."
                  : "Для сводного отчёта выберите поле с двумя утверждёнными пробами."}
              </p>
            )
          )}
        </section>
      )}
      <section
        className={`panel ${styles.recordsPanel}`}
        aria-label="История отчётов по полям"
      >
        <h2>История отчётов по полям</h2>
        {data.history.length ? (
          <ul>
            {data.history
              .slice(0, pageSize)
              .map(({ id, context, version, created_at, current, kind }) => (
                <li key={id}>
                  <Link className={styles.recordLink} href={`${path}/${id}`}>
                    {workFieldReportNumber(context.fieldCode, version, kind)}
                  </Link>
                  <small>
                    {kind === "passport" ? "Паспорт поля" : "Сводный отчёт"} ·{" "}
                    {context.field} · {labDate(created_at)} ·{" "}
                    {current ? "Актуальная версия" : "Архивная версия"}
                  </small>
                </li>
              ))}
          </ul>
        ) : (
          <p>На этой странице пока нет отчётов по полям.</p>
        )}
        {(page > 1 || data.history.length > pageSize) && (
          <nav className={styles.header} aria-label="Страницы отчётов по полям">
            {page > 1 && (
              <Link href={pageLink(page - 1)}>Предыдущая страница</Link>
            )}
            {data.history.length > pageSize && (
              <Link href={pageLink(page + 1)}>Следующая страница</Link>
            )}
          </nav>
        )}
      </section>
    </main>
  );
}
