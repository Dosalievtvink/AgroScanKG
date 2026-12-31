"use client";

import { useActionState } from "react";
import { createWorkReport } from "@/app/work/report-actions";
import styles from "./work.module.css";

export function WorkReportForm({
  organization,
  sample,
  approval,
}: {
  organization: string;
  sample: string;
  approval: string;
}) {
  const [state, action, pending] = useActionState(createWorkReport, {
    ok: false,
    message: "",
  });
  return (
    <form
      action={action}
      className={styles.form}
      aria-label="Сформировать отчёт"
    >
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="sample" value={sample} />
      <input type="hidden" name="approval" value={approval} />
      <label>
        Заключение специалиста
        <textarea name="conclusion" rows={3} maxLength={4000} />
      </label>
      <label>
        Ограничения применимости
        <textarea name="limitations" rows={2} maxLength={2000} />
      </label>
      {state.message && <p role="alert">{state.message}</p>}
      <button className="button button-primary" disabled={pending}>
        Сформировать отчёт
      </button>
    </form>
  );
}
