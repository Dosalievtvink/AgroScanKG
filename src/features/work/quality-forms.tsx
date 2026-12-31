"use client";

import { useActionState } from "react";
import { decideWorkQuality } from "@/app/work/quality-actions";
import { issueWorkInvitation } from "@/app/work/invitation-actions";
import { saveWorkLab } from "@/app/work/laboratory-actions";
import {
  workDecisionLabel,
  workDecisionNeedsReason,
  type WorkDecision,
} from "@/domain/work-quality";
import styles from "./work.module.css";

export function WorkQualityForm({
  organization,
  sample,
  decision,
}: {
  organization: string;
  sample: string;
  decision: WorkDecision;
}) {
  const [state, action, pending] = useActionState(decideWorkQuality, {
    ok: false,
    message: "",
  });
  const label = workDecisionLabel[decision];
  return (
    <form action={action} className={styles.form} aria-label={label}>
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="sample" value={sample} />
      <input type="hidden" name="decision" value={decision} />
      {workDecisionNeedsReason(decision) && (
        <label>
          Причина
          <input name="reason" minLength={3} maxLength={1500} required />
        </label>
      )}
      {state.message && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button
        className={
          "button " +
          (decision === "submit" || decision === "approve"
            ? "button-primary"
            : "button-secondary")
        }
        disabled={pending}
      >
        {label}
      </button>
    </form>
  );
}

export function WorkInvitationForm({ organization }: { organization: string }) {
  const [state, action, pending] = useActionState(issueWorkInvitation, {
    message: "",
  });
  return (
    <form
      action={action}
      className={styles.form}
      aria-label="Пригласить сотрудника"
    >
      <input type="hidden" name="organization" value={organization} />
      <label>
        Почта сотрудника
        <input name="email" type="email" maxLength={254} required />
      </label>
      <label>
        Роль сотрудника
        <select name="role">
          <option value="laboratory-specialist">Лаборант</option>
          <option value="field-specialist">Полевой специалист</option>
          <option value="agronomist">Агроном</option>
        </select>
      </label>
      <button className="button button-primary" disabled={pending}>
        Создать приглашение
      </button>
      {state.message && (
        <p role={state.invitation ? "status" : "alert"}>{state.message}</p>
      )}
      {state.invitation && (
        <a
          className={styles.recordLink}
          href={state.invitation}
          rel="noreferrer"
        >
          Ссылка для активации
        </a>
      )}
    </form>
  );
}

export function WithdrawWorkMeasurement({
  organization,
  sample,
  measurement,
}: {
  organization: string;
  sample: string;
  measurement: string;
}) {
  const [state, action, pending] = useActionState(saveWorkLab, {
    ok: false,
    message: "",
  });
  return (
    <details>
      <summary className={styles.recordLink}>Исключить измерение</summary>
      <form
        action={action}
        className={styles.form}
        aria-label="Исключить измерение"
      >
        <input type="hidden" name="kind" value="withdraw" />
        <input type="hidden" name="organization" value={organization} />
        <input type="hidden" name="sample" value={sample} />
        <input type="hidden" name="measurement" value={measurement} />
        <label>
          Причина
          <input name="reason" minLength={3} maxLength={1500} required />
        </label>
        {state.message && (
          <p role={state.ok ? "status" : "alert"}>{state.message}</p>
        )}
        <button className="button button-secondary" disabled={pending}>
          Исключить
        </button>
      </form>
    </details>
  );
}
