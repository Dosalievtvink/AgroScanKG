"use client";

import { useActionState } from "react";
import { saveWorkQualityLog } from "@/app/work/quality-log-actions";
import {
  workInstrumentEventLabel,
  type WorkInstrumentEvent,
} from "@/domain/work-quality";
import styles from "./work.module.css";

const initial = { ok: false, message: "" };

export function WorkInstrumentForm({ organization }: { organization: string }) {
  const [state, action, pending] = useActionState(saveWorkQualityLog, initial);
  return (
    <form action={action} className={styles.form} aria-label="Добавить прибор">
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="kind" value="instrument" />
      <label>
        Код прибора
        <input name="code" maxLength={48} required />
      </label>
      <label>
        Название прибора
        <input name="name" maxLength={120} required />
      </label>
      <label>
        Серийный номер
        <input name="serial" maxLength={100} />
      </label>
      {state.message && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button className="button button-primary" disabled={pending}>
        Добавить прибор
      </button>
    </form>
  );
}

export function WorkInstrumentEventForm({
  organization,
  kind,
  instruments,
}: {
  organization: string;
  kind: WorkInstrumentEvent;
  instruments: { id: string; code: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(saveWorkQualityLog, initial);
  return (
    <form
      action={action}
      className={styles.form}
      aria-label={workInstrumentEventLabel[kind]}
    >
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="kind" value={kind} />
      <label>
        Прибор
        <select name="instrument" defaultValue="" required>
          <option value="" disabled>
            Выберите прибор
          </option>
          {instruments.map(({ id, code, name }) => (
            <option value={id} key={id}>
              {code} · {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Дата и время операции (Бишкек)
        <input type="datetime-local" name="performedAt" required />
      </label>
      {kind === "calibration" && (
        <label>
          Результат
          <select name="outcome" defaultValue="" required>
            <option value="" disabled>
              Выберите результат
            </option>
            <option value="pass">Годен</option>
            <option value="fail">Не прошёл калибровку</option>
          </select>
        </label>
      )}
      <label>
        Что выполнено
        <textarea
          name="details"
          rows={2}
          minLength={3}
          maxLength={1500}
          required
        />
      </label>
      {state.message && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button className="button button-primary" disabled={pending}>
        Сохранить запись
      </button>
    </form>
  );
}

export function WorkDeviationForm({
  organization,
  sample,
  deviation,
}: {
  organization: string;
  sample: string;
  deviation?: string;
}) {
  const [state, action, pending] = useActionState(saveWorkQualityLog, initial);
  const label = deviation ? "Закрыть отклонение" : "Записать отклонение";
  return (
    <form action={action} className={styles.form} aria-label={label}>
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="sample" value={sample} />
      <input
        type="hidden"
        name="kind"
        value={deviation ? "resolve" : "deviation"}
      />
      {deviation && <input type="hidden" name="deviation" value={deviation} />}
      <label>
        {deviation ? "Как устранено" : "Нарушение методики"}
        <textarea
          name="details"
          rows={2}
          minLength={3}
          maxLength={1500}
          required
        />
      </label>
      {state.message && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button className="button button-secondary" disabled={pending}>
        {label}
      </button>
    </form>
  );
}
