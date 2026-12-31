"use client";

import { useActionState, useState } from "react";
import { createWorkFieldReport } from "@/app/work/report-actions";
import {
  fieldReportSampleLimit,
  type FieldReportKind,
} from "@/domain/work-field-reports";
import type { SampleType } from "@/domain/types";
import { statusText } from "@/features/records/labels";
import { reportDate, reportText } from "@/features/reports/report-text";
import { choose } from "@/locales/messages";
import { useSettings } from "@/providers/settings";
import styles from "./work.module.css";

export function FieldReportForm({
  organization,
  field,
  kind,
  samples,
}: {
  organization: string;
  field: string;
  kind: FieldReportKind;
  samples: {
    sample: string;
    approval: string;
    code: string;
    material: SampleType;
    collectedAt: string;
  }[];
}) {
  const language = useSettings((state) => state.language);
  const t = reportText(language);
  const passport = kind === "passport";
  const submitLabel = passport
    ? choose(
        language,
        "Сформировать паспорт",
        "Паспорт түзүү",
        "Generate passport",
      )
    : t.generate;
  const [state, action, pending] = useActionState(createWorkFieldReport, {
    ok: false,
    message: "",
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [conclusion, setConclusion] = useState("");
  const [limitations, setLimitations] = useState("");
  const selectionHint = choose(
    language,
    `Выберите от 2 до ${fieldReportSampleLimit} проб.`,
    `2ден ${fieldReportSampleLimit}ка чейинки үлгүнү тандаңыз.`,
    `Select 2 to ${fieldReportSampleLimit} samples.`,
  );
  return (
    <form action={action} className={styles.form} aria-label={submitLabel}>
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="field" value={field} />
      <input type="hidden" name="kind" value={kind} />
      {!passport && (
        <fieldset className={styles.reportChoices}>
          <legend>{t.validated}</legend>
          <p>{selectionHint}</p>
          {samples.map(({ sample, approval, code, material, collectedAt }) => {
            const checked = selected.includes(sample);
            return (
              <label key={sample}>
                <input
                  type="checkbox"
                  name="source"
                  value={`${sample}:${approval}`}
                  checked={checked}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setSelected((ids) =>
                      checked
                        ? [...ids, sample]
                        : ids.filter((id) => id !== sample),
                    );
                  }}
                  disabled={
                    pending ||
                    (!checked && selected.length >= fieldReportSampleLimit)
                  }
                />
                <span>
                  <strong>{code}</strong>
                  <small>
                    {statusText(material, language)} ·{" "}
                    {reportDate(collectedAt, language)}
                  </small>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      <label>
        {t.notes}
        <textarea
          name="conclusion"
          rows={3}
          maxLength={4000}
          value={conclusion}
          onChange={(event) => setConclusion(event.target.value)}
        />
      </label>
      <label>
        {t.scope}
        <textarea
          name="limitations"
          rows={2}
          maxLength={2000}
          value={limitations}
          onChange={(event) => setLimitations(event.target.value)}
        />
      </label>
      {state.message && <p role="alert">{state.message}</p>}
      <button
        className="button button-primary"
        disabled={pending || (!passport && selected.length < 2)}
      >
        {pending ? t.generating : submitLabel}
      </button>
    </form>
  );
}
