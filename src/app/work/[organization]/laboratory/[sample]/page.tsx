import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import {
  canCreateFieldReports,
  canReadFieldReports,
  canReadMeasurements,
  canReadQualityReviews,
  canWriteMeasurements,
  type SampleType,
} from "@/domain";
import { canReceiveWorkSample } from "@/domain/work-laboratory";
import { WorkLabForm } from "@/features/work/laboratory-forms";
import { WorkReportForm } from "@/features/work/report-form";
import { WorkDeviationForm } from "@/features/work/quality-log-forms";
import {
  WithdrawWorkMeasurement,
  WorkQualityForm,
} from "@/features/work/quality-forms";
import {
  workDecisionPast,
  canWriteWorkQualityLog,
  workControlLabel,
  workDeviationStage,
  workQualityChoices,
  workStatusLabel,
  type WorkDecision,
  type WorkControlKind,
  type WorkSampleStatus,
} from "@/domain/work-quality";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { activeMethodProfiles } from "@/server/work-method-profiles";
import { labDate, materialLabel, workLabRole } from "@/server/work-laboratory";
import {
  workCheckState,
  workDeviations,
  workInstruments,
  workReplicateComparisons,
} from "@/server/work-quality-operations";

export const dynamic = "force-dynamic";

type SampleRow = {
  code: string;
  status: WorkSampleStatus;
  material: SampleType;
  collected_at: Date;
  received_at: Date | null;
  field: string;
  latitude: number | null;
  longitude: number | null;
  control_kind: WorkControlKind | null;
  control_reference: string | null;
};
type Result = {
  id: string;
  analyte: string;
  value: string;
  unit: string;
  qualifier: string;
  method: string;
  measured_at: Date;
  notes: string | null;
  withdrawn_at: Date | null;
  withdraw_reason: string | null;
  replicate_number: number | null;
  instrument_code: string | null;
  import_file: string | null;
  import_row: number | null;
  method_reference: string | null;
};
type DecisionRow = {
  id: string;
  decision: WorkDecision;
  actor_name: string;
  reason: string | null;
  created_at: Date;
  snapshot_count: number | null;
};

export default async function WorkSample({
  params,
}: {
  params: Promise<{ organization: string; sample: string }>;
}) {
  const session = await requireWorkSession();
  const { organization, sample } = await params;
  if (
    !z.uuid().safeParse(organization).success ||
    !z.uuid().safeParse(sample).success
  )
    notFound();
  const data = await withTransaction(async (db) => {
    const role = await workLabRole(db, organization, session.user.id);
    if (!role) return null;
    const { rows } = await db.query<SampleRow>(
      `SELECT s.code,s.status,s.material,s.collected_at,s.received_at,s.control_kind,s.control_reference,f.name AS field,
      ST_Y(s.location) AS latitude,ST_X(s.location) AS longitude
      FROM agroscan.samples s JOIN agroscan.fields f ON f.organization_id=s.organization_id AND f.id=s.field_id
      WHERE s.organization_id=$1 AND s.id=$2`,
      [organization, sample],
    );
    const record = rows[0];
    if (!record) return null;
    const readResults = canReadMeasurements(role, record.status);
    const measurements = readResults
      ? (
          await db.query<Result>(
            `SELECT m.id,m.analyte,m.value::text,m.unit,m.qualifier,m.method,m.measured_at,m.notes,m.withdrawn_at,
              m.withdraw_reason,m.replicate_number,i.code AS instrument_code,b.file_name AS import_file,m.import_row,p.reference AS method_reference
            FROM agroscan.measurements m LEFT JOIN agroscan.lab_instruments i
              ON i.organization_id=m.organization_id AND i.id=m.instrument_id
            LEFT JOIN agroscan.lab_measurement_imports b ON b.organization_id=m.organization_id AND b.id=m.import_job_id
            LEFT JOIN agroscan.lab_method_profiles p ON p.organization_id=m.organization_id AND p.id=m.method_profile_id
            WHERE m.organization_id=$1 AND m.sample_id=$2 ORDER BY m.measured_at DESC,m.id LIMIT 250`,
            [organization, sample],
          )
        ).rows
      : [];
    const history = readResults
      ? (
          await db.query<DecisionRow>(
            `SELECT id,decision,actor_name,reason,created_at,jsonb_array_length(measurement_snapshot) AS snapshot_count
        FROM agroscan.quality_decisions WHERE organization_id=$1 AND sample_id=$2
        ORDER BY created_at DESC,id LIMIT 100`,
            [organization, sample],
          )
        ).rows
      : [];
    const writeMeasurements =
      record.status === "received" && canWriteMeasurements(role, record.status);
    const instruments = writeMeasurements
      ? await workInstruments(db, organization)
      : [];
    const profiles = writeMeasurements
      ? await activeMethodProfiles(db, organization, record.material)
      : [];
    const comparisons = readResults
      ? await workReplicateComparisons(db, organization, sample)
      : [];
    const deviations = readResults
      ? await workDeviations(db, organization, sample)
      : [];
    const check =
      readResults && record.status === "quality-review"
        ? await workCheckState(db, organization, sample)
        : null;
    return {
      role,
      record,
      measurements,
      history,
      instruments,
      profiles,
      comparisons,
      deviations,
      check,
    };
  });
  if (!data) notFound();
  const {
    role,
    record,
    measurements,
    history,
    instruments,
    profiles,
    comparisons,
    deviations,
    check,
  } = data;
  const qualityChoices = workQualityChoices(
    role,
    record.status,
    check?.checked,
  );
  const writeDeviations =
    canWriteWorkQualityLog(role) && workDeviationStage(record.status);
  const activeApproval =
    !record.control_kind &&
    record.status === "approved" &&
    history[0]?.decision === "approve"
      ? history[0].id
      : null;
  const activeMeasurements = measurements.some((entry) => !entry.withdrawn_at);
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={"/work/" + organization + "/laboratory"}>
          К рабочей лаборатории
        </Link>
        {canReadFieldReports(role) && (
          <Link href={`/work/${organization}/reports`}>Отчёты</Link>
        )}
        {canReadQualityReviews(role) && (
          <Link href={`/work/${organization}/laboratory/quality`}>
            Контроль качества
          </Link>
        )}
      </header>
      <div>
        <h1>{record.code}</h1>
        <p>
          {record.field} · {materialLabel[record.material]} ·{" "}
          {check?.checked
            ? "Проверена"
            : record.status === "received" && activeMeasurements
              ? "Измерена"
              : workStatusLabel[record.status]}
        </p>
      </div>
      <section className={"panel " + styles.recordsPanel}>
        <h2>Сведения о пробе</h2>
        <p>Отбор: {labDate(record.collected_at)}</p>
        {record.received_at && <p>Приёмка: {labDate(record.received_at)}</p>}
        {record.control_kind && (
          <p>
            {workControlLabel[record.control_kind]} · {record.control_reference}
          </p>
        )}
        {record.latitude !== null && (
          <p>
            Координаты: {record.latitude}, {record.longitude}
          </p>
        )}
        {record.status === "registered" && canReceiveWorkSample(role) && (
          <WorkLabForm
            kind="receive"
            organization={organization}
            sample={sample}
          />
        )}
      </section>
      {canReadMeasurements(role, record.status) && (
        <div className={styles.records}>
          <section className={"panel " + styles.recordsPanel}>
            <h2>Измерения</h2>
            {measurements.length ? (
              <ul>
                {measurements.map((entry) => (
                  <li key={entry.id}>
                    <strong>
                      {entry.analyte} ·{" "}
                      {entry.qualifier === "less-than"
                        ? "< "
                        : entry.qualifier === "greater-than"
                          ? "> "
                          : ""}
                      {entry.value.replace(".", ",")} {entry.unit}
                    </strong>
                    <small>
                      {entry.method} · {labDate(entry.measured_at)}
                    </small>
                    {entry.replicate_number !== null && (
                      <small>Измерение № {entry.replicate_number}</small>
                    )}
                    {entry.instrument_code && (
                      <small>Прибор {entry.instrument_code}</small>
                    )}
                    {entry.method_reference && (
                      <small>
                        Документ методики · {entry.method_reference}
                      </small>
                    )}
                    {entry.import_file && (
                      <small>
                        Импорт · {entry.import_file} · строка {entry.import_row}
                      </small>
                    )}
                    {entry.notes && <small>{entry.notes}</small>}
                    {entry.withdrawn_at ? (
                      <small>
                        Исключено · {labDate(entry.withdrawn_at)} ·{" "}
                        {entry.withdraw_reason}
                      </small>
                    ) : (
                      record.status === "received" &&
                      canWriteMeasurements(role, record.status) && (
                        <WithdrawWorkMeasurement
                          organization={organization}
                          sample={sample}
                          measurement={entry.id}
                        />
                      )
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Измерений пока нет.</p>
            )}
            {measurements.length === 250 && (
              <small>Показаны 250 последних измерений.</small>
            )}
          </section>
          {record.status === "received" &&
            canWriteMeasurements(role, record.status) && (
              <section className={"panel " + styles.recordsPanel}>
                <h2>Новое измерение</h2>
                <WorkLabForm
                  kind="measurement"
                  organization={organization}
                  sample={sample}
                  instruments={instruments}
                  profiles={profiles}
                />
              </section>
            )}
        </div>
      )}
      {comparisons.length > 0 && (
        <section className={`panel ${styles.recordsPanel}`}>
          <h2>Сравнение повторных измерений</h2>
          <p>
            Размах рассчитан для количественных значений с совпадающими
            показателем, единицей и методикой.
          </p>
          <ul>
            {comparisons.map((row) => (
              <li key={JSON.stringify([row.analyte, row.unit, row.method])}>
                <strong>
                  {row.analyte} · {row.method}
                </strong>
                <small>
                  {row.count} изм. · {row.lowest.replace(".", ",")}–
                  {row.highest.replace(".", ",")} {row.unit} · размах{" "}
                  {row.spread.replace(".", ",")} {row.unit}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(writeDeviations || deviations.length > 0) && (
        <section className={`panel ${styles.recordsPanel}`}>
          <h2>Отклонения методики</h2>
          {deviations.length > 0 && (
            <ul>
              {deviations.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.details}</strong>
                  <small>
                    {entry.resolved_at ? "Закрыто" : "Открыто"} ·{" "}
                    {entry.creator_name} · {labDate(entry.created_at)}
                  </small>
                  {entry.resolved_at && (
                    <small>
                      {entry.resolution} · {entry.resolver_name} ·{" "}
                      {labDate(entry.resolved_at)}
                    </small>
                  )}
                  {writeDeviations && !entry.resolved_at && (
                    <details>
                      <summary className={styles.recordLink}>
                        Закрыть отклонение
                      </summary>
                      <WorkDeviationForm
                        organization={organization}
                        sample={sample}
                        deviation={entry.id}
                      />
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          {writeDeviations && (
            <WorkDeviationForm organization={organization} sample={sample} />
          )}
        </section>
      )}
      {(qualityChoices.length > 0 || history.length > 0) && (
        <section
          className={"panel " + styles.recordsPanel}
          aria-label="Контроль качества"
        >
          <h2>Контроль качества</h2>
          {record.status === "quality-review" && (
            <p>
              {check?.has_deviation
                ? "Закройте открытые отклонения перед проверкой и утверждением."
                : "Утверждение выполняет сотрудник, который не вносил измерения и не отправлял пробу на проверку."}
            </p>
          )}
          <div className={styles.records}>
            {qualityChoices.map((decision) => (
              <WorkQualityForm
                key={decision}
                organization={organization}
                sample={sample}
                decision={decision}
              />
            ))}
          </div>
          {history.length > 0 && (
            <ul aria-label="История контроля качества">
              {history.map((entry) => (
                <li key={entry.id}>
                  <strong>{workDecisionPast[entry.decision]}</strong>
                  <small>
                    {entry.actor_name} · {labDate(entry.created_at)}
                  </small>
                  {entry.reason && <small>{entry.reason}</small>}
                  {entry.snapshot_count !== null && (
                    <small>
                      Измерений в утверждённой версии: {entry.snapshot_count}
                    </small>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {activeApproval && canCreateFieldReports(role) && (
        <section className={`panel ${styles.recordsPanel}`}>
          <h2>Лабораторный отчёт</h2>
          <WorkReportForm
            organization={organization}
            sample={sample}
            approval={activeApproval}
          />
        </section>
      )}
    </main>
  );
}
