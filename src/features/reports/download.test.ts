import Papa from "papaparse";
import { expect, test } from "vitest";
import { serializeReportCsv } from "./download";

test("CSV protects report text from formula interpretation and preserves numeric values", () => {
  const csv = serializeReportCsv([
    ["DEMO", "С запятой, и «кавычками»"],
    ["  =SUM(A1)", "@A2", -1.4, null],
  ]);
  expect(Papa.parse<string[]>(csv).data).toEqual([
    ["DEMO", "С запятой, и «кавычками»"],
    ["'  =SUM(A1)", "'@A2", "-1.4", ""],
  ]);
});
