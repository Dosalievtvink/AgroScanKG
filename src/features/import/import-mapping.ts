import { type MeasurementImportRow, type MeasurementQualifier } from "@/domain";
import {
  importTemplateHeaders,
  type ImportCell,
  type ImportSource,
} from "./parsers";

export const importFields = importTemplateHeaders;
export const requiredImportFields = importFields.slice(0, 6);
export type ImportField = (typeof importFields)[number];
export type ImportMapping = Record<ImportField, number | null>;

export type MappingIssue = {
  rowNumber?: number;
  code:
    | "required"
    | "duplicate"
    | "invalid-number"
    | "invalid-date"
    | "invalid-qualifier";
  field: ImportField;
};

function normalize(value: string) {
  return value.toLowerCase().replace(/[\s_-]/g, "");
}

export function autoMap(headers: readonly string[]): ImportMapping {
  const keys = headers.map(normalize);
  return Object.fromEntries(
    importFields.map((field) => {
      const index = keys.indexOf(normalize(field));
      return [field, index < 0 ? null : index];
    }),
  ) as ImportMapping;
}

export function mappingIssues(mapping: ImportMapping): MappingIssue[] {
  const fields = new Map<number, ImportField>();
  const errors: MappingIssue[] = [];
  for (const field of importFields) {
    const index = mapping[field];
    if (index === null) {
      if (requiredImportFields.includes(field))
        errors.push({ code: "required", field });
    } else if (fields.has(index)) {
      errors.push({ code: "duplicate", field });
    } else {
      fields.set(index, field);
    }
  }
  return errors;
}

export function displayCell(cell: ImportCell | undefined): string {
  if (cell instanceof Date)
    return Number.isFinite(cell.getTime()) ? cell.toISOString() : "";
  return cell == null ? "" : String(cell).trim();
}

export function importNumber(cell: ImportCell | undefined): number | undefined {
  const value = displayCell(cell);
  if (!/^[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:e[-+]?\d+)?$/i.test(value))
    return undefined;
  const number = Number(value.replace(",", "."));
  return Number.isFinite(number) ? number : undefined;
}

export function importDate(cell: ImportCell | undefined): string | undefined {
  // XLSX date cells encode calendar time without a time zone. The parser's Date preserves the sheet's wall-clock in UTC fields.
  const value =
    cell instanceof Date
      ? displayCell(cell).replace(/Z$/, "")
      : displayCell(cell);
  const match =
    /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2}(?:\.\d{1,3})?))?(Z|[-+]\d{2}:\d{2})?)?$/i.exec(
      value,
    );
  if (!match) return undefined;
  const [, day, time, seconds, zone] = match;
  const calendarDay = new Date(day + "T00:00:00Z");
  if (
    !Number.isFinite(calendarDay.getTime()) ||
    calendarDay.toISOString().slice(0, 10) !== day
  )
    return undefined;
  if (time && (Number(time.slice(0, 2)) > 23 || Number(time.slice(3)) > 59))
    return undefined;
  const date = new Date(
    day +
      "T" +
      (time ?? "00:00") +
      ":" +
      (seconds ?? "00") +
      (zone?.toUpperCase() ?? "+06:00"),
  );
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

const qualifiers = new Map<string, MeasurementQualifier>([
  ["equals", "equals"],
  ["=", "equals"],
  ["less-than", "less-than"],
  ["<", "less-than"],
  ["greater-than", "greater-than"],
  [">", "greater-than"],
]);

export function importRows(source: ImportSource, mapping: ImportMapping) {
  const rows: MeasurementImportRow[] = [];
  const issues: MappingIssue[] = [];
  for (const row of source.rows) {
    const cell = (field: ImportField) => {
      const index = mapping[field];
      return index === null ? undefined : row.cells[index];
    };
    const sampleCode = displayCell(cell("sampleCode"));
    const analyte = displayCell(cell("analyte"));
    const unit = displayCell(cell("unit"));
    const method = displayCell(cell("method"));
    const rawQualifier = displayCell(cell("qualifier")).toLowerCase();
    const qualifier = rawQualifier ? qualifiers.get(rawQualifier) : "equals";
    const value = importNumber(cell("value"));
    const measuredAt = importDate(cell("measuredAt"));
    for (const field of ["sampleCode", "analyte", "unit", "method"] as const) {
      if (!displayCell(cell(field)))
        issues.push({ rowNumber: row.rowNumber, code: "required", field });
    }
    if (value === undefined)
      issues.push({
        rowNumber: row.rowNumber,
        code: "invalid-number",
        field: "value",
      });
    if (measuredAt === undefined)
      issues.push({
        rowNumber: row.rowNumber,
        code: "invalid-date",
        field: "measuredAt",
      });
    if (!qualifier)
      issues.push({
        rowNumber: row.rowNumber,
        code: "invalid-qualifier",
        field: "qualifier",
      });
    if (
      !sampleCode ||
      !analyte ||
      !unit ||
      !method ||
      value === undefined ||
      !measuredAt ||
      !qualifier
    )
      continue;
    rows.push({
      sampleCode,
      rowNumber: row.rowNumber,
      input: {
        analyte,
        value,
        unit,
        method,
        measuredAt,
        qualifier,
        notes: displayCell(cell("notes")) || undefined,
      },
    });
  }
  return { rows, issues };
}
