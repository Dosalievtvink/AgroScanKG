import { describe, expect, it } from "vitest";
import {
  autoMap,
  importDate,
  importNumber,
  importRows,
  mappingIssues,
} from "./import-mapping";
import { parseImportCsv } from "./parsers";

describe("laboratory import mapping", () => {
  it("recognizes common header spacing and rejects reused input columns", () => {
    const mapping = autoMap([
      "sample_code",
      "Analyte",
      "Value",
      "Unit",
      "Method",
      "Measured At",
    ]);
    expect(mappingIssues(mapping)).toEqual([]);
    expect(mappingIssues({ ...mapping, unit: mapping.value })).toContainEqual({
      code: "duplicate",
      field: "unit",
    });
  });

  it("validates and maps an arbitrary column order with decimal-comma values", () => {
    const source = parseImportCsv(
      "методика;проба;дата;анализ;единица;число;знак\r\nПотенциометрия;LAB-1-0004;2026-12-06T12:00;pH;pH;6,8;<",
    );
    const { rows, issues } = importRows(source, {
      sampleCode: 1,
      analyte: 3,
      value: 5,
      unit: 4,
      method: 0,
      measuredAt: 2,
      qualifier: 6,
      notes: null,
    });
    expect(issues).toEqual([]);
    expect(rows).toEqual([
      {
        sampleCode: "LAB-1-0004",
        rowNumber: 2,
        input: {
          analyte: "pH",
          value: 6.8,
          unit: "pH",
          method: "Потенциометрия",
          measuredAt: "2026-12-06T06:00:00.000Z",
          qualifier: "less-than",
          notes: undefined,
        },
      },
    ]);
  });

  it("preserves explicit time zones and rejects impossible dates", () => {
    expect(importDate("2024-02-29T14:00+03:00")).toBe(
      "2024-02-29T11:00:00.000Z",
    );
    expect(importDate("2026-02-29T14:00")).toBeUndefined();
    expect(importDate(new Date("2026-12-06T11:30:00Z"))).toBe(
      "2026-12-06T05:30:00.000Z",
    );
  });

  it("rejects ambiguous numbers and invalid qualifiers with the original row number", () => {
    expect(importNumber("1,234.0")).toBeUndefined();
    expect(importNumber("2,5e-4")).toBe(0.00025);
    const source = parseImportCsv(
      "sampleCode,analyte,value,unit,method,measuredAt,qualifier\nLAB-1-0004,pH,6.8,pH,Method,2026-12-06,constructor",
    );
    expect(importRows(source, autoMap(source.headers)).issues).toEqual([
      { rowNumber: 2, field: "qualifier", code: "invalid-qualifier" },
    ]);
  });
});
