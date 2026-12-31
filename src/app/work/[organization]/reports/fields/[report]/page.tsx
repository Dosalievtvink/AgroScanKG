import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { canCreateFieldReports } from "@/domain";
import { ReportExport } from "@/features/reports/report-export";
import { reportCoordinates, reportText } from "@/features/reports/report-text";
import styles from "@/features/reports/reports.module.css";
import { ReportFieldMap } from "@/features/work/report-field-map";
import {
  workReportExportRows,
  WorkReportMeasurements,
  WorkReportNotes,
} from "@/features/work/report-document";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import {
  getWorkFieldReport,
  workFieldReportNumber,
} from "@/server/work-field-reports";
import { labDate, materialLabel } from "@/server/work-laboratory";
import { workReportRole } from "@/server/work-reports";

const t = reportText("ru");
const hectares = new Intl.NumberFormat("ru-KG", { maximumFractionDigits: 4 });
const passportScope =
  "Реквизиты и контур зафиксированы на дату формирования паспорта. Площадь по контуру рассчитана по сохранённой геометрии.";

export default async function WorkFieldReport({
  params,
}: {
  params: Promise<{ organization: string; report: string }>;
}) {
  const { user } = await requireWorkSession();
  const { organization, report } = await params;
  if (
    !z.uuid().safeParse(organization).success ||
    !z.uuid().safeParse(report).success
  )
    notFound();
  const result = await withTransaction(async (db) => {
    const role = await workReportRole(db, organization, user.id);
    if (!role) return null;
    const data = await getWorkFieldReport(db, organization, report);
    return data && { data, canCreate: canCreateFieldReports(role) };
  });
  if (!result) notFound();
  const { data, canCreate } = result;
  const { context, samples, version, current } = data;
  const passport = data.kind === "passport";
  const title = passport ? "Паспорт поля" : "Сводный отчёт по полю";
  const number = workFieldReportNumber(context.fieldCode, version, data.kind);
  const status = current ? "Актуальная версия" : "Архивная версия";
  const rows = passport
    ? [
        [
          t.code,
          t.reportName,
          t.version,
          t.reportDate,
          t.generatedBy,
          t.client,
          t.farm,
          t.field,
          "Код поля",
          "Площадь в реестре, га",
          "Площадь по контуру, га",
          "Версия контура",
          t.status,
          t.notes,
          t.scope,
        ],
        [
          number,
          title,
          version,
          data.created_at.toISOString(),
          data.creator_name,
          context.customer,
          context.farm,
          context.field,
          context.fieldCode,
          context.registeredArea,
          context.boundaryArea,
          context.boundaryVersion,
          status,
          data.conclusion,
          [passportScope, data.limitations].filter(Boolean).join("\n"),
        ],
      ]
    : workReportExportRows({ ...data, title, number, status }, samples);
  const base = `/work/${organization}/reports/fields`;
  return (
    <main className={`${styles.layout} ${styles.workLayout}`}>
      <header className={styles.toolbar}>
        <Link href={base}>К отчётам по полям</Link>
        {canCreate && (
          <Link
            href={`${base}?${new URLSearchParams({ field: data.field_id, kind: data.kind })}`}
          >
            Подготовить версию
          </Link>
        )}
        <ReportExport filename={number} rows={rows} language="ru" />
      </header>
      <article className={`panel ${styles.document}`} id="report-document">
        <header className={styles.documentHeader}>
          <Brand />
          <strong className={current ? styles.approved : styles.archive}>
            {status}
          </strong>
        </header>
        <div className={styles.reportHeading}>
          <h1>{title}</h1>
          <p>
            {t.code} {number} · {t.version} {version}
          </p>
        </div>
        <dl className={styles.facts}>
          {[
            [t.client, context.customer],
            [t.farm, context.farm],
            [t.field, `${context.field} · ${context.fieldCode}`],
            [t.reportDate, labDate(data.created_at)],
            [t.generatedBy, data.creator_name],
            ...(passport
              ? [
                  [
                    "Площадь в реестре",
                    context.registeredArea == null
                      ? t.fallback
                      : `${hectares.format(context.registeredArea)} га`,
                  ],
                  [
                    "Площадь по контуру",
                    context.boundaryArea == null
                      ? t.fallback
                      : `${hectares.format(context.boundaryArea)} га`,
                  ],
                  ["Версия контура", context.boundaryVersion ?? t.fallback],
                ]
              : [[t.samples, samples.length]]),
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <ReportFieldMap
          boundary={context.boundary}
          samples={samples.map(({ context }) => context)}
          boundaryOnly={passport}
        />
        {!passport && (
          <section className={styles.reportSamples}>
            <h2>Результаты по пробам</h2>
            {samples.map((sample) => {
              const item = sample.context;
              return (
                <section
                  key={sample.id}
                  className={styles.sample}
                  aria-label={item.code}
                >
                  <header>
                    <div>
                      <h3>{item.code}</h3>
                      <p>{materialLabel[item.material]}</p>
                    </div>
                    <strong className={styles.approved}>{t.approved}</strong>
                  </header>
                  <dl className={styles.sampleFacts}>
                    {[
                      [t.sampledAt, labDate(new Date(item.collectedAt))],
                      [
                        t.coordinates,
                        reportCoordinates(
                          item.latitude ?? undefined,
                          item.longitude ?? undefined,
                        ),
                      ],
                      [t.approver, sample.reviewer],
                      [t.reviewedAt, labDate(sample.approved_at)],
                    ].map(
                      ([label, value]) =>
                        value && (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                          </div>
                        ),
                    )}
                  </dl>
                  <WorkReportMeasurements
                    measurements={sample.measurements}
                    label={`Измерения ${item.code}`}
                  />
                </section>
              );
            })}
          </section>
        )}
        <WorkReportNotes
          conclusion={data.conclusion}
          limitations={data.limitations}
          scopeDescription={passport ? passportScope : undefined}
        />
      </article>
    </main>
  );
}
