"use client";

import { adviceText } from "@/features/records/field-advice";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check } from "lucide-react";
import { Brand } from "@/components/brand";
import {
  canReadFieldReports,
  type ApprovedSampleResult,
  type FieldReport,
  type Scope,
} from "@/domain";
import { statusText } from "@/features/records/labels";
import { ReportFieldMap } from "@/features/work/report-field-map";
import { choose, roleLabel, type Language } from "@/locales/messages";
import { useWorkspace } from "@/providers/workspace";
import { repository } from "@/repositories";
import chuyBoundaries from "@/repositories/chuy-fields.geojson.json";
import { ReportExport } from "./report-export";
import {
  reportCoordinates,
  reportDate,
  reportNumber,
  reportText,
} from "./report-text";
import styles from "./reports.module.css";

const signs = { equals: "", "less-than": "<", "greater-than": ">" } as const;

function reportRows(report: FieldReport, language: Language) {
  const t = reportText(language);
  const advice = adviceText(language);
  const header = [
    "DEMO",
    t.code,
    t.reportName,
    t.version,
    t.reportDate,
    t.generatedBy,
    t.client,
    t.farm,
    t.field,
    t.area,
    `${t.field} · ${t.latitude}`,
    `${t.field} · ${t.longitude}`,
    t.sample,
    t.type,
    t.sampledAt,
    t.depth,
    `${t.sample} · ${t.latitude}`,
    `${t.sample} · ${t.longitude}`,
    t.approver,
    t.reviewedAt,
    t.status,
    t.analyte,
    t.qualifier,
    t.value,
    t.unit,
    t.method,
    t.measuredAt,
    t.measurementNotes,
    t.notes,
    t.scope,
    ...(report.recommendation
      ? [
          advice.conclusion,
          advice.problems,
          advice.actions,
          advice.priority,
          t.approver,
          t.reviewedAt,
        ]
      : []),
  ];
  const rows = report.samples.flatMap(({ sample, review, measurements }) =>
    measurements.map((measurement) => [
      "DEMO",
      report.number,
      report.title,
      report.version,
      report.createdAt,
      roleLabel(report.createdByRole, language),
      report.customerName ?? report.customerId,
      report.farm.name,
      report.field.name,
      report.field.areaHa,
      report.field.latitude,
      report.field.longitude,
      sample.code,
      statusText(sample.type, language),
      sample.sampledAt,
      sample.depthCm,
      sample.latitude,
      sample.longitude,
      review.reviewer,
      review.createdAt,
      t.approved,
      measurement.analyte,
      signs[measurement.qualifier ?? "equals"] || "=",
      measurement.value,
      measurement.unit,
      measurement.method,
      measurement.measuredAt,
      measurement.notes,
      report.notes,
      report.limitations,
      ...(report.recommendation
        ? [
            report.recommendation.conclusion,
            report.recommendation.problems,
            report.recommendation.actions,
            advice.priorities[report.recommendation.priority],
            roleLabel(report.recommendation.approvedByRole, language),
            report.recommendation.approvedAt,
          ]
        : []),
    ]),
  );
  return [header, ...rows];
}

function SampleSection({
  result,
  language,
}: {
  result: ApprovedSampleResult;
  language: Language;
}) {
  const t = reportText(language);
  const { sample, review, measurements } = result;
  const gps = reportCoordinates(sample.latitude, sample.longitude);
  return (
    <section className={styles.sample}>
      <header>
        <div>
          <h3>{sample.code}</h3>
          <p>
            {statusText(sample.type, language)} · {t.sampledAt}{" "}
            {reportDate(sample.sampledAt, language)}
          </p>
        </div>
        <span className={styles.approved}>
          <Check size={13} /> {t.approved}
        </span>
      </header>
      <dl className={styles.sampleFacts}>
        <div>
          <dt>{t.approver}</dt>
          <dd>
            {review.reviewer} · {roleLabel(review.reviewerRole, language)}
          </dd>
        </div>
        <div>
          <dt>{t.reviewedAt}</dt>
          <dd>{reportDate(review.createdAt, language)}</dd>
        </div>
        {gps && (
          <div>
            <dt>{t.coordinates}</dt>
            <dd>{gps}</dd>
          </div>
        )}
        {sample.depthCm !== undefined && (
          <div>
            <dt>{t.depth}</dt>
            <dd>{reportNumber(sample.depthCm, language)}</dd>
          </div>
        )}
      </dl>
      <div className={styles.measurementWrap}>
        <table className={`${styles.table} ${styles.measurements}`}>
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
            {measurements.map((measurement) => (
              <tr key={measurement.id}>
                <th scope="row">
                  {measurement.analyte}
                  {measurement.notes && <small>{measurement.notes}</small>}
                </th>
                <td className={styles.value}>
                  {signs[measurement.qualifier ?? "equals"]}
                  {reportNumber(measurement.value, language)}
                </td>
                <td>{measurement.unit}</td>
                <td>{measurement.method}</td>
                <td>{reportDate(measurement.measuredAt, language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ReportDocument({
  report,
  language,
}: {
  report: FieldReport;
  language: Language;
}) {
  const t = reportText(language);
  const gps = reportCoordinates(report.field.latitude, report.field.longitude);
  const compact =
    report.samples.length === 1 && report.samples[0].measurements.length <= 4;
  const ftw = chuyBoundaries.features.find(({ id }) => id === report.field.id);
  const source =
    ftw &&
    JSON.stringify(ftw.geometry) === JSON.stringify(report.field.boundary)
      ? "Fields of the World 2025 · CC BY 4.0"
      : undefined;
  return (
    <article
      className={`panel ${styles.document}${compact ? ` ${styles.compactPrint}` : ""}`}
      id="report-document"
    >
      <header className={styles.documentHeader}>
        <Brand />
        <strong className={styles.demo}>DEMO</strong>
      </header>
      <div className={styles.reportHeading}>
        <h1>{report.title}</h1>
        <p>
          {t.code} {report.number} · {t.version} {report.version}
        </p>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>{t.reportDate}</dt>
          <dd>{reportDate(report.createdAt, language)}</dd>
        </div>
        <div>
          <dt>{t.generatedBy}</dt>
          <dd>{roleLabel(report.createdByRole, language)}</dd>
        </div>
        <div>
          <dt>{t.client}</dt>
          <dd>{report.customerName ?? report.customerId}</dd>
        </div>
        <div>
          <dt>{t.farm}</dt>
          <dd>{report.farm.name}</dd>
        </div>
        <div>
          <dt>{t.field}</dt>
          <dd>
            {report.field.name} · {report.field.code}
          </dd>
        </div>
        <div>
          <dt>{t.area}</dt>
          <dd>{reportNumber(report.field.areaHa, language)}</dd>
        </div>
        {gps && (
          <div>
            <dt>{t.coordinates}</dt>
            <dd>{gps}</dd>
          </div>
        )}
      </dl>
      <ReportFieldMap
        boundary={report.field.boundary}
        samples={report.samples.map(({ sample }) => sample)}
        language={language}
        attribution={source}
      />
      <div className={styles.reportSamples}>
        <h2>
          {t.validated} <span>{report.samples.length}</span>
        </h2>
        {report.samples.map((result) => (
          <SampleSection
            key={result.sample.id}
            result={result}
            language={language}
          />
        ))}
      </div>
      <section className={styles.reportNotes}>
        {report.recommendation &&
          (() => {
            const advice = adviceText(language);
            const recommendation = report.recommendation;
            return (
              <div>
                <h2>{advice.title}</h2>
                <p>
                  {t.approved} ·{" "}
                  {roleLabel(recommendation.approvedByRole, language)} ·{" "}
                  {reportDate(recommendation.approvedAt, language)}
                </p>
                <p>
                  {advice.priority} ·{" "}
                  {advice.priorities[recommendation.priority]}
                </p>
                <h3>{advice.conclusion}</h3>
                <p>{recommendation.conclusion}</p>
                {recommendation.problems && (
                  <>
                    <h3>{advice.problems}</h3>
                    <p>{recommendation.problems}</p>
                  </>
                )}
                <h3>{advice.actions}</h3>
                <p>{recommendation.actions}</p>
              </div>
            );
          })()}
        <div>
          <h2>{t.scope}</h2>
          <p>
            {choose(
              language,
              "Лабораторные значения синтетические и предназначены для демонстрации.",
              "Лабораториялык маанилер синтетикалык жана көрсөтүү үчүн берилген.",
              "Laboratory values are synthetic and for demonstration use.",
            )}
          </p>
          <p>{t.scopeDescription}</p>
          {report.limitations && <p>{report.limitations}</p>}
        </div>
        {report.notes && (
          <div>
            <h2>{t.notes}</h2>
            <p>{report.notes}</p>
          </div>
        )}
      </section>
    </article>
  );
}

function ReportDetail({
  scope,
  id,
  language,
}: {
  scope: Scope;
  id: string;
  language: Language;
}) {
  const t = reportText(language);
  const query = useQuery({
    queryKey: [
      "field-reports",
      scope.organizationId,
      "report",
      id,
      scope.role,
      scope.customerId,
    ],
    queryFn: () => repository.getFieldReport(scope, id),
  });
  const report = query.data;
  return (
    <div className={styles.layout}>
      <div className={styles.toolbar}>
        <Link href="/reports">
          <ArrowLeft size={16} />
          {t.back}
        </Link>
        {report && (
          <ReportExport
            filename={report.number}
            rows={reportRows(report, language)}
            language={language}
          />
        )}
      </div>
      {query.isPending ? (
        <div role="status" className={`panel ${styles.panel}`}>
          {t.loading}
        </div>
      ) : query.isError ? (
        <div className={`panel ${styles.panel}`}>
          <p role="alert">{query.error.message}</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void query.refetch()}
          >
            {t.retry}
          </button>
        </div>
      ) : (
        <ReportDocument report={query.data} language={language} />
      )}
    </div>
  );
}

export function ReportDetailPage({ id }: { id: string }) {
  const { scope, language, loading } = useWorkspace();
  const t = reportText(language);
  if (loading) return <p role="status">{t.loading}</p>;
  if (!canReadFieldReports(scope.role))
    return (
      <div className={`panel ${styles.panel}`}>
        <h1>{t.title}</h1>
        <p>{t.denied}</p>
      </div>
    );
  return <ReportDetail scope={scope} id={id} language={language} />;
}
