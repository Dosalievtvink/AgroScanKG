import {
  canWriteMeasurements,
  WorkspaceError,
  type Measurement,
  type MeasurementImportIssue,
  type MeasurementImportRow,
  type MeasurementInput,
  type Sample,
  type Scope,
} from "../domain";
import { measurementImportKey } from "../domain/measurement-import";
import { validateMeasurement } from "../domain/validation";

interface ImportCandidate {
  rowNumber: number;
  sample: Sample;
  input: MeasurementInput;
}

export async function planMeasurementImport(
  scope: Scope,
  rows: readonly MeasurementImportRow[],
  samples: readonly Sample[],
  readExisting: (sample: Sample) => Promise<Measurement[]>,
): Promise<{ accepted: ImportCandidate[]; issues: MeasurementImportIssue[] }> {
  const samplesByCode = new Map(
    samples.map((sample) => [sample.code.toLowerCase(), sample]),
  );
  const errors: MeasurementImportIssue[] = [];
  const candidates: ImportCandidate[] = [];
  for (const [index, row] of rows.entries()) {
    const rowNumber =
      row.rowNumber && Number.isSafeInteger(row.rowNumber) && row.rowNumber > 0
        ? row.rowNumber
        : index + 1;
    try {
      const sampleCode = row.sampleCode.trim();
      if (!sampleCode) {
        throw new WorkspaceError("invalid", "Укажите код образца.");
      }
      const sample = samplesByCode.get(sampleCode.toLowerCase());
      if (!sample) {
        throw new WorkspaceError(
          "not-found",
          "Образец с таким кодом отсутствует в этой организации.",
        );
      }
      if (
        sample.archivedAt ||
        !canWriteMeasurements(scope.role, sample.status)
      ) {
        throw new WorkspaceError(
          "forbidden",
          "Образец должен быть доступен для записи измерений.",
        );
      }
      candidates.push({
        rowNumber,
        sample,
        input: validateMeasurement(row.input, sample),
      });
    } catch (error) {
      if (!(error instanceof WorkspaceError)) throw error;
      errors.push({ rowNumber, code: error.code, message: error.message });
    }
  }

  const uniqueSamples = new Map(
    candidates.map(({ sample }) => [sample.id, sample]),
  );
  const existing = await Promise.all(
    Array.from(uniqueSamples.values(), readExisting),
  );
  const existingKeys = new Set(
    existing.flat().map((item) => measurementImportKey(item.sampleId, item)),
  );
  const batchKeys = new Map<string, number>();
  const accepted: ImportCandidate[] = [];
  for (const candidate of candidates) {
    const key = measurementImportKey(candidate.sample.id, candidate.input);
    const earlierRow = batchKeys.get(key);
    if (existingKeys.has(key)) {
      errors.push({
        rowNumber: candidate.rowNumber,
        code: "duplicate",
        message: "Такое измерение уже сохранено для образца.",
      });
    } else if (earlierRow !== undefined) {
      errors.push({
        rowNumber: candidate.rowNumber,
        code: "duplicate",
        message: `Повторяет измерение из строки ${earlierRow}.`,
      });
    } else {
      batchKeys.set(key, candidate.rowNumber);
      accepted.push(candidate);
    }
  }
  return {
    accepted,
    issues: errors.sort((first, second) => first.rowNumber - second.rowNumber),
  };
}
