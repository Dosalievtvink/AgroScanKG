import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type {
  MeasurementImportIssue,
  MeasurementInput,
  MeasurementQualifier,
  SampleType,
} from "@/domain";
import { measurementImportKey } from "@/domain/measurement-import";
import { measurementSchema } from "@/domain/validation";

type WorkImportRow = { sampleCode: string; rowNumber: number; input: unknown };
type Sample = {
  id: string;
  code: string;
  status: string;
  collected_at: Date;
  material: SampleType;
};
type Candidate = {
  sample: string;
  material: SampleType;
  rowNumber: number;
  input: MeasurementInput;
};
type SavedMeasurement = Omit<MeasurementInput, "value" | "measuredAt"> & {
  sample_id: string;
  value: string;
  measured_at: Date;
  qualifier: MeasurementQualifier;
};

export async function planWorkImport(
  db: PoolClient,
  organization: string,
  rows: WorkImportRow[],
  lockSamples: boolean,
) {
  const codes = [...new Set(rows.map(({ sampleCode }) => sampleCode.trim()))];
  const { rows: samples } = await db.query<Sample>(
    `SELECT id,code,status,collected_at,material FROM agroscan.samples WHERE organization_id=$1
       AND lower(code) IN (SELECT lower(code) FROM unnest($2::text[]) AS requested(code))
     ORDER BY id ${lockSamples ? "FOR UPDATE" : ""}`,
    [organization, codes],
  );
  const samplesByCode = new Map<string, Sample | null>();
  const exactCodes = new Map(samples.map((sample) => [sample.code, sample]));
  for (const sample of samples) {
    const key = sample.code.toLowerCase();
    samplesByCode.set(key, samplesByCode.has(key) ? null : sample);
  }
  const issues: MeasurementImportIssue[] = [];
  const candidates: Candidate[] = [];
  const usedRows = new Set<number>();
  const now = Date.now();
  for (const { sampleCode, rowNumber, input } of rows) {
    const key = sampleCode.trim();
    const sample = exactCodes.get(key) ?? samplesByCode.get(key.toLowerCase());
    let issue: Omit<MeasurementImportIssue, "rowNumber"> | undefined;
    const parsed = measurementSchema.safeParse(input);
    if (usedRows.has(rowNumber))
      issue = { code: "duplicate", message: "Номер строки повторяется." };
    else if (sample === null)
      issue = {
        code: "conflict",
        message:
          "Коды нескольких проб отличаются только регистром. Введите код точно как в реестре.",
      };
    else if (!sample)
      issue = {
        code: "not-found",
        message: "Проба с таким кодом не найдена в вашей организации.",
      };
    else if (sample.status !== "received")
      issue = {
        code: "forbidden",
        message:
          "Импорт доступен только для принятых проб до проверки качества.",
      };
    else if (!parsed.success)
      issue = {
        code: "invalid",
        message: parsed.error.issues[0]?.message ?? "Проверьте измерение.",
      };
    else {
      const time = new Date(parsed.data.measuredAt);
      if (
        !Number.isFinite(time.getTime()) ||
        !/(?:Z|[+-]\d{2}:\d{2})$/.test(parsed.data.measuredAt)
      ) {
        issue = {
          code: "invalid",
          message: "Укажите время измерения с часовым поясом.",
        };
      } else if (time < sample.collected_at || time.getTime() > now) {
        issue = {
          code: "invalid",
          message:
            "Время измерения должно быть между отбором пробы и текущим моментом.",
        };
      } else {
        candidates.push({
          sample: sample.id,
          material: sample.material,
          rowNumber,
          input: { ...parsed.data, measuredAt: time.toISOString() },
        });
      }
    }
    usedRows.add(rowNumber);
    if (issue) issues.push({ rowNumber, ...issue });
  }
  if (!candidates.length) return { accepted: [], issues };
  const { rows: saved } = await db.query<SavedMeasurement>(
    `SELECT sample_id,analyte,value::text,unit,method,measured_at,qualifier FROM agroscan.measurements
     WHERE organization_id=$1 AND sample_id=ANY($2::uuid[]) AND measured_at=ANY($3::timestamptz[]) AND withdrawn_at IS NULL`,
    [
      organization,
      [...new Set(candidates.map(({ sample }) => sample))],
      [...new Set(candidates.map(({ input }) => input.measuredAt))],
    ],
  );
  const known = new Set(
    saved.map((value) =>
      measurementImportKey(value.sample_id, {
        ...value,
        value: Number(value.value),
        measuredAt: value.measured_at.toISOString(),
      }),
    ),
  );
  const batch = new Map<string, number>();
  const accepted = [];
  for (const candidate of candidates) {
    const { sample, input, rowNumber } = candidate;
    const key = measurementImportKey(sample, input);
    const earlier = batch.get(key);
    if (known.has(key))
      issues.push({
        rowNumber,
        code: "duplicate",
        message: "Такое измерение уже сохранено для пробы.",
      });
    else if (earlier !== undefined)
      issues.push({
        rowNumber,
        code: "duplicate",
        message: `Повторяет измерение из строки ${earlier}.`,
      });
    else {
      batch.set(key, rowNumber);
      accepted.push(candidate);
    }
  }
  return { accepted, issues: issues.sort((a, b) => a.rowNumber - b.rowNumber) };
}

export async function insertWorkImport(
  db: PoolClient,
  organization: string,
  job: string,
  operator: string,
  instrument: string | null,
  candidates: Candidate[],
) {
  const values = candidates.map(({ sample, material, input, rowNumber }) => ({
    id: randomUUID(),
    sample_id: sample,
    material,
    analyte: input.analyte,
    value: input.value,
    unit: input.unit,
    method: input.method,
    measured_at: input.measuredAt,
    qualifier: input.qualifier ?? "equals",
    notes: input.notes || null,
    import_row: rowNumber,
  }));
  await db.query(
    `WITH incoming AS (
       SELECT * FROM jsonb_to_recordset($5::jsonb) AS i(id uuid,sample_id uuid,analyte text,value numeric,
         unit text,method text,measured_at timestamptz,qualifier text,notes text,import_row integer,material text)
     ), measurement_groups AS (
       SELECT DISTINCT sample_id,analyte,unit,method FROM incoming
     ), previous AS (
       SELECT g.*,greatest(max(m.replicate_number),count(m.id)) AS last_repeat FROM measurement_groups g
       LEFT JOIN agroscan.measurements m ON m.organization_id=$1 AND m.sample_id=g.sample_id
         AND m.analyte=g.analyte AND m.unit=g.unit AND m.method=g.method
       GROUP BY g.sample_id,g.analyte,g.unit,g.method
     )
     INSERT INTO agroscan.measurements (organization_id,id,sample_id,analyte,value,unit,method,measured_at,
       qualifier,notes,recorded_by,instrument_id,replicate_number,import_job_id,import_row,method_profile_id)
     SELECT $1,i.id,i.sample_id,i.analyte,i.value,i.unit,i.method,i.measured_at,i.qualifier,i.notes,
       $3,$4,p.last_repeat+row_number() OVER (PARTITION BY i.sample_id,i.analyte,i.unit,i.method ORDER BY i.import_row),$2,i.import_row,profile.id
     FROM incoming i JOIN previous p USING (sample_id,analyte,unit,method)
     LEFT JOIN agroscan.lab_method_profiles profile ON profile.organization_id=$1 AND profile.material=i.material
       AND profile.analyte=i.analyte AND profile.unit=i.unit AND profile.method=i.method AND profile.archived_at IS NULL`,
    [organization, job, operator, instrument, JSON.stringify(values)],
  );
}
