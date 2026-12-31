"use client";

import { Download, Printer } from "lucide-react";
import { useState } from "react";
import type { Language } from "@/locales/messages";
import {
  downloadReportCsv,
  downloadReportXlsx,
  type ReportRows,
} from "./download";
import { reportText } from "./report-text";
import styles from "./reports.module.css";

export function ReportExport({
  filename,
  rows,
  language,
}: {
  filename: string;
  rows: ReportRows;
  language: Language;
}) {
  const t = reportText(language);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  async function exportReport(format: "csv" | "xlsx") {
    setExportError("");
    setExporting(true);
    try {
      if (format === "csv") downloadReportCsv(filename, rows);
      else await downloadReportXlsx(filename, rows);
    } catch (failure) {
      setExportError(
        failure instanceof Error ? failure.message : t.exportError,
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className={styles.reportActions}>
      <button
        type="button"
        className="button button-secondary"
        disabled={exporting}
        onClick={() => void exportReport("csv")}
      >
        <Download size={16} /> {t.csv}
      </button>
      <button
        type="button"
        className="button button-secondary"
        disabled={exporting}
        onClick={() => void exportReport("xlsx")}
      >
        <Download size={16} /> {t.xlsx}
      </button>
      <button
        type="button"
        className="button button-primary"
        onClick={() => window.print()}
      >
        <Printer size={16} /> {t.print}
      </button>
      {exportError && (
        <p className={styles.error} role="alert">
          {exportError}
        </p>
      )}
    </div>
  );
}
