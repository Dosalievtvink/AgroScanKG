import { reportText } from "@/features/reports/report-text";
import styles from "@/features/reports/reports.module.css";
import { labDate, materialLabel } from "@/server/work-laboratory";
import type {
  WorkReportContext,
  WorkReportMeasurement,
} from "@/server/work-reports";

const t = reportText("ru");
const signs = { equals: "=", "less-than": "<", "greater-than": ">" } as const;

type SampleReport = {
  context: WorkReportContext;
  reviewer: string;
  approved_at: Date;
  measurements: WorkReportMeasurement[];
};

export function workReportExportRows(
  report: {
    number: string;
    title: string;
    version: number;
    created_at: Date;
    creator_name: string;
    status: string;
    conclusion: string;
    limitations: string;
  },
  samples: SampleReport[],
) {
  return [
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
      t.sample,
      t.type,
      t.sampledAt,
      t.latitude,
      t.longitude,
      t.approver,
      t.reviewedAt,
      t.status,
      t.analyte,
      t.qualifier,
      t.value,
      t.unit,
      t.method,
      "Документ методики",
      "Прибор",
      "Номер повторности",
      t.measuredAt,
      t.measurementNotes,
      t.notes,
      t.scope,
    ],
    ...samples.flatMap(({ context, reviewer, approved_at, measurements }) =>
      measurements.map((entry) => [
        report.number,
        report.title,
        report.version,
        report.created_at.toISOString(),
        report.creator_name,
        context.customer,
        context.farm,
        context.field,
        context.fieldCode,
        context.code,
        materialLabel[context.material],
        context.collectedAt,
        context.latitude,
        context.longitude,
        reviewer,
        approved_at.toISOString(),
        `${t.approved} · ${report.status}`,
        entry.analyte,
        signs[entry.qualifier],
        Number(entry.value),
        entry.unit,
        entry.method,
        entry.method_reference,
        [entry.instrument_code, entry.instrument_name]
          .filter(Boolean)
          .join(" · "),
        entry.replicate_number,
        entry.measured_at,
        entry.notes,
        report.conclusion,
        [t.scopeDescription, report.limitations].filter(Boolean).join("\n"),
      ]),
    ),
  ];
}

export function WorkReportMeasurements({
  measurements,
  label,
}: {
  measurements: WorkReportMeasurement[];
  label?: string;
}) {
  return (
    <div className={styles.measurementWrap}>
      <table
        className={`${styles.table} ${styles.measurements}`}
        aria-label={label}
      >
        <thead>
          <tr>
            <th scope="col">{t.analyte}</th>
            <th scope="col">{t.value}</th>
            <th scope="col">{t.unit}</th>
            <th scope="col">{t.method}</th>
            <th scope="col">{t.measuredAt}</th>
          </tr>
        </thead>
        <tbody>
          {measurements.map((entry) => (
            <tr key={entry.id}>
              <th scope="row">
                {entry.analyte}
                {entry.notes && <small>{entry.notes}</small>}
              </th>
              <td className={styles.value}>
                {entry.qualifier === "equals" ? "" : signs[entry.qualifier]}
                {entry.value.replace(".", ",")}
              </td>
              <td>{entry.unit}</td>
              <td>
                {entry.method}
                {entry.method_reference && (
                  <small>{entry.method_reference}</small>
                )}
                {entry.instrument_code && (
                  <small>
                    {entry.instrument_code} · {entry.instrument_name}
                  </small>
                )}
                {entry.replicate_number && (
                  <small>Измерение № {entry.replicate_number}</small>
                )}
              </td>
              <td>{labDate(new Date(entry.measured_at))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WorkReportNotes({
  conclusion,
  limitations,
  scopeDescription = t.scopeDescription,
}: {
  conclusion: string;
  limitations: string;
  scopeDescription?: string;
}) {
  return (
    <section className={styles.reportNotes}>
      {conclusion && (
        <div>
          <h2>{t.notes}</h2>
          <p>{conclusion}</p>
        </div>
      )}
      <div>
        <h2>{t.scope}</h2>
        <p>{scopeDescription}</p>
        {limitations && <p>{limitations}</p>}
      </div>
    </section>
  );
}
