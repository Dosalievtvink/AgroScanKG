"use client";

import { useActionState, useState } from "react";
import { saveWorkLab } from "@/app/work/laboratory-actions";
import type { ActionState } from "@/app/work/actions";
import type { SampleType } from "@/domain";
import { workControlKinds, workControlLabel } from "@/domain/work-quality";
import styles from "./work.module.css";

const initial: ActionState = { ok: false, message: "" };
export function WorkLabForm({
  organization,
  kind,
  sample,
  fields = [],
  instruments = [],
  profiles = [],
  initialMaterial = "soil",
}: {
  organization: string;
  kind: "sample" | "receive" | "measurement";
  sample?: string;
  fields?: { id: string; name: string; code: string }[];
  instruments?: { id: string; name: string; code: string }[];
  profiles?: {
    id: string;
    analyte: string;
    unit: string;
    method: string;
    reference: string | null;
  }[];
  initialMaterial?: SampleType;
}) {
  const [state, action, pending] = useActionState(saveWorkLab, initial);
  const [profileId, setProfileId] = useState("");
  const profile = profiles.find((item) => item.id === profileId);
  const label =
    kind === "sample"
      ? "Зарегистрировать пробу"
      : kind === "receive"
        ? "Принять пробу"
        : "Добавить измерение";
  return (
    <form action={action} className={styles.form} aria-label={label}>
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="kind" value={kind} />
      {sample && <input type="hidden" name="sample" value={sample} />}
      {kind === "sample" && (
        <>
          <label>
            Поле
            <select name="field" defaultValue="" required>
              <option value="" disabled>
                Выберите поле
              </option>
              {fields.map(({ id, name, code }) => (
                <option key={id} value={id}>
                  {name} · {code}
                </option>
              ))}
            </select>
          </label>
          <label>
            Код пробы
            <input name="code" maxLength={48} required />
          </label>
          <label>
            Материал
            <select
              key={initialMaterial}
              name="material"
              defaultValue={initialMaterial}
            >
              <option value="soil">Почва</option>
              <option value="water">Вода</option>
              <option value="plant-tissue">Растительный материал</option>
            </select>
          </label>
          <label>
            Дата и время отбора (Бишкек)
            <input name="collected" type="datetime-local" required />
          </label>
          <div className={styles.formColumns}>
            <label>
              Широта
              <input name="latitude" inputMode="decimal" maxLength={18} />
            </label>
            <label>
              Долгота
              <input name="longitude" inputMode="decimal" maxLength={18} />
            </label>
          </div>
          <details>
            <summary className={styles.recordLink}>Контрольная проба</summary>
            <label>
              Тип контроля
              <select name="controlKind" defaultValue="">
                <option value="">Обычная проба</option>
                {workControlKinds.map((value) => (
                  <option key={value} value={value}>
                    {workControlLabel[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Описание контроля
              <input name="controlReference" maxLength={500} />
            </label>
          </details>
        </>
      )}
      {kind === "measurement" && (
        <>
          {profiles.length > 0 && (
            <label>
              Запись справочника
              <select
                name="profile"
                value={profile?.id ?? ""}
                onChange={(event) => setProfileId(event.target.value)}
              >
                <option value="">Ручной ввод</option>
                {profiles.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.analyte} · {item.unit} · {item.method}
                  </option>
                ))}
              </select>
            </label>
          )}
          {profile?.reference && <small>{profile.reference}</small>}
          {!profile && (
            <label>
              Показатель
              <input name="analyte" maxLength={120} required />
            </label>
          )}
          <div className={styles.formColumns}>
            <label>
              Значение
              <input name="value" inputMode="decimal" maxLength={32} required />
            </label>
            {!profile && (
              <label>
                Единица
                <input name="unit" maxLength={40} required />
              </label>
            )}
          </div>
          <label>
            Квалификатор
            <select name="qualifier" defaultValue="equals">
              <option value="equals">=</option>
              <option value="less-than">&lt;</option>
              <option value="greater-than">&gt;</option>
            </select>
          </label>
          {!profile && (
            <label>
              Методика
              <input name="method" maxLength={200} required />
            </label>
          )}
          {instruments.length > 0 && (
            <label>
              Прибор
              <select name="instrument" defaultValue="">
                <option value="">Не указан</option>
                {instruments.map(({ id, name, code }) => (
                  <option key={id} value={id}>
                    {code} · {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Дата и время измерения (Бишкек)
            <input name="measuredAt" type="datetime-local" required />
          </label>
          <label>
            Примечание
            <input name="notes" maxLength={2000} />
          </label>
        </>
      )}
      {state.message && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button
        className="button button-primary"
        disabled={pending || (kind === "sample" && fields.length === 0)}
      >
        {label}
      </button>
    </form>
  );
}
