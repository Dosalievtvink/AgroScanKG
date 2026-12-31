import { Advice } from "@/features/work/advice";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { ReportExport } from "@/features/reports/report-export";
import { reportCoordinates, reportText } from "@/features/reports/report-text";
import styles from "@/features/reports/reports.module.css";
import {
  workReportExportRows,
  WorkReportMeasurements,
  WorkReportNotes,
} from "@/features/work/report-document";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { labDate, materialLabel } from "@/server/work-laboratory";
import {
  getWorkReport,
  workReportNumber,
  workReportRole,
} from "@/server/work-reports";

const t = reportText("ru");
const titles = {
  soil: "Анализ почвы",
  water: "Анализ воды",
  "plant-tissue": "Анализ растительного материала",
};

export default async function WorkReport({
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
  const data = await withTransaction(async (db) => {
    if (!(await workReportRole(db, organization, user.id))) return null;
    return getWorkReport(db, organization, report);
  });
  if (!data) notFound();

  const { context, measurements, version, current } = data;
  const number = workReportNumber(context.code, version);
  const title = titles[context.material];
  const status = current ? "Актуальная версия" : "Архивная версия";
  const coords = reportCoordinates(
    context.latitude ?? undefined,
    context.longitude ?? undefined,
  );
  const facts = [
    [t.client, context.customer],
    [t.farm, context.farm],
    [t.field, `${context.field} · ${context.fieldCode}`],
    [t.sample, context.code],
    [t.type, materialLabel[context.material]],
    [t.sampledAt, labDate(new Date(context.collectedAt))],
    [t.coordinates, coords],
    [t.reportDate, labDate(data.created_at)],
    [t.generatedBy, data.creator_name],
    [t.approver, data.reviewer],
    [t.reviewedAt, labDate(data.approved_at)],
    [t.status, `${t.approved} · ${status}`],
  ] as const;
  const rows = workReportExportRows({ ...data, number, title, status }, [data]);
  const base = `/work/${organization}`;
  return (
    <main className={`${styles.layout} ${styles.workLayout}`}>
      <header className={styles.toolbar}>
        <Link href={`${base}/reports`}>К отчётам</Link>
        <Link href={`${base}/laboratory/${data.sample_id}`}>К пробе</Link>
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
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
        </dl>
        <section className={styles.reportSamples}>
          <h2>Результаты измерений</h2>
          <WorkReportMeasurements measurements={measurements} />
        </section>
        <WorkReportNotes
          conclusion={data.conclusion}
          limitations={data.limitations}
        />
      </article>
      {current && (
        <Advice
          org={organization}
          report={report}
          labels={measurements.map(
            (m) => m.analyte + " · " + m.value + " " + m.unit,
          )}
        />
      )}
    </main>
  );
}
