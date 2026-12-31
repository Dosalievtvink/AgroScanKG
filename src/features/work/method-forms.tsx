"use client";

import { useActionState } from "react";
import { saveLabMethod } from "@/app/work/method-actions";
import { sampleTypes } from "@/domain";
import { choose } from "@/locales/messages";
import { useSettings } from "@/providers/settings";
import styles from "./work.module.css";

const initial = { ok: false, message: "" };

export function WorkMethodForm({ organization }: { organization: string }) {
  const [state, action, pending] = useActionState(saveLabMethod, initial);
  const language = useSettings((settings) => settings.language);
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const label = t("Добавить методику", "Методика кошуу", "Add method");
  const materials = {
    soil: t("Почва", "Топурак", "Soil"),
    water: t("Вода", "Суу", "Water"),
    "plant-tissue": t(
      "Растительный материал",
      "Өсүмдүк материалы",
      "Plant tissue",
    ),
  };
  return (
    <form className={styles.form} action={action} aria-label={label}>
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="kind" value="create" />
      <label>
        {t("Материал пробы", "Үлгүнүн материалы", "Sample material")}
        <select name="material" defaultValue="soil">
          {sampleTypes.map((material) => (
            <option key={material} value={material}>
              {materials[material]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Показатель", "Көрсөткүч", "Analyte")}
        <input name="analyte" maxLength={120} required />
      </label>
      <label>
        {t("Единица измерения", "Өлчөө бирдиги", "Unit")}
        <input name="unit" maxLength={40} required />
      </label>
      <label>
        {t("Название методики", "Методиканын аталышы", "Method name")}
        <input name="method" maxLength={200} required />
      </label>
      <label>
        {t(
          "Номер или версия документа",
          "Документтин номери же нускасы",
          "Document identifier or version",
        )}
        <input name="reference" maxLength={250} />
      </label>
      {state.message && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button className="button button-primary" disabled={pending}>
        {label}
      </button>
    </form>
  );
}

export function WorkMethodStatusForm({
  organization,
  profile,
  archived,
}: {
  organization: string;
  profile: string;
  archived: boolean;
}) {
  const [state, action, pending] = useActionState(saveLabMethod, initial);
  const language = useSettings((settings) => settings.language);
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const label = archived
    ? t(
        "Восстановить методику",
        "Методиканы калыбына келтирүү",
        "Restore method",
      )
    : t("Подтвердить архивирование", "Архивдөөнү ырастоо", "Confirm archiving");
  const form = (
    <form className={styles.form} action={action} aria-label={label}>
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="profile" value={profile} />
      <input
        type="hidden"
        name="kind"
        value={archived ? "restore" : "archive"}
      />
      {state.message && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button className="button button-secondary" disabled={pending}>
        {label}
      </button>
    </form>
  );
  return archived ? (
    form
  ) : (
    <details>
      <summary className={styles.recordLink}>
        {t("Архивировать методику", "Методиканы архивдөө", "Archive method")}
      </summary>
      {form}
    </details>
  );
}
