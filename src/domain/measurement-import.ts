import { WorkspaceError } from "./rules";
import type { MeasurementInput } from "./types";

export interface MeasurementImportIssue {
  rowNumber: number;
  code: WorkspaceError["code"];
  message: string;
}

export interface MeasurementImportPreview {
  valid: number;
  issues: MeasurementImportIssue[];
}

export class MeasurementImportError extends WorkspaceError {
  readonly rowNumber: number;

  constructor(issue: MeasurementImportIssue) {
    super(issue.code, issue.message);
    this.name = "MeasurementImportError";
    this.rowNumber = issue.rowNumber;
  }
}

function normalizedLabel(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizedImportTime(value: string) {
  if (value.length === 10) return value;
  const withOffset = /(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    ? value
    : `${value}+06:00`;
  return new Date(withOffset).toISOString();
}

export function measurementImportKey(
  sampleId: string,
  input: MeasurementInput,
): string {
  const label = input.unit.normalize("NFKC").trim();
  const unit = label.toLowerCase() === "ph" ? "pH" : label;
  return JSON.stringify([
    sampleId,
    normalizedLabel(input.analyte),
    input.value,
    unit,
    normalizedLabel(input.method),
    normalizedImportTime(input.measuredAt),
    input.qualifier ?? "equals",
  ]);
}
