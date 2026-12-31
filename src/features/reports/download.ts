import Papa from "papaparse";

type Cell = string | number | null | undefined;
export type ReportRows = readonly (readonly Cell[])[];

export function serializeReportCsv(rows: ReportRows) {
  return Papa.unparse(
    rows.map((row) => row.map((value) => value ?? "")),
    { escapeFormulae: /^\s*[=+@-]|^[\t\r\n]/ },
  );
}

function downloadFile(filename: string, content: Blob) {
  const url = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reportFilename(name: string, extension: "csv" | "xlsx") {
  const literal = name.trim().replace(/[<>:"/\\|?*]/g, "_");
  const stem = literal || "agroscan-report";
  return stem.toLowerCase().endsWith("." + extension) ? stem : stem + "." + extension;
}

export function downloadReportCsv(filename: string, rows: ReportRows) {
  downloadFile(
    reportFilename(filename, "csv"),
    new Blob(["\uFEFF", serializeReportCsv(rows)], {
      type: "text/csv;charset=utf-8",
    }),
  );
}

export async function downloadReportXlsx(filename: string, rows: ReportRows) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const cells = rows.map((row) =>
    row.map((value) => {
      if (typeof value === "string") return { type: String, value };
      if (typeof value === "number") return { type: Number, value };
      return null;
    }),
  );
  await writeXlsxFile(cells).toFile(reportFilename(filename, "xlsx"));
}
