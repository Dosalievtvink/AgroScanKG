"use client";

import { useActionState } from "react";
import { createWorkRecord, type ActionState } from "@/app/work/actions";
import styles from "./work.module.css";

type Kind = "customers" | "farms" | "fields";
type Choice = { id: string; name: string };
const initial: ActionState = { ok: false, message: "" };
const actionLabels: Record<Kind, string> = {
  customers: "Добавить клиента",
  farms: "Добавить хозяйство",
  fields: "Добавить поле",
};

export function WorkRecordForm({
  kind,
  organization,
  choices = [],
}: {
  kind: Kind;
  organization: string;
  choices?: Choice[];
}) {
  const [state, action, pending] = useActionState(createWorkRecord, initial);
  const chosen = kind === "customers" || choices.length > 0;
  return (
    <form
      action={action}
      className={styles.form}
      aria-label={actionLabels[kind]}
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="organization" value={organization} />
      <label>
        Название
        <input name="name" minLength={2} maxLength={120} required />
      </label>
      {kind !== "customers" && (
        <label>
          {kind === "farms" ? "Клиент" : "Хозяйство"}
          <select
            name={kind === "farms" ? "customer" : "farm"}
            defaultValue=""
            required
          >
            <option value="" disabled>
              Выберите запись
            </option>
            {choices.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === "fields" && (
        <div className={styles.formColumns}>
          <label>
            Код поля
            <input name="code" maxLength={48} required />
          </label>
          <label>
            Площадь, га
            <input name="area" inputMode="decimal" required />
          </label>
        </div>
      )}
      {state.message && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button className="button button-primary" disabled={pending || !chosen}>
        {actionLabels[kind]}
      </button>
    </form>
  );
}
