"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  canWriteMeasurements,
  measurementQualifiers,
  type Measurement,
  type MeasurementInput,
  type Sample,
  type Scope,
} from "@/domain";
import { choose, type Language } from "@/locales/messages";
import { repository } from "@/repositories";
import styles from "./measurements.module.css";

const timeZone = "Asia/Bishkek";

function text(language: Language) {
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  return {
    title: t(
      "Лабораторные измерения",
      "Лабораториялык өлчөөлөр",
      "Laboratory measurements",
    ),
    source: t(
      "Ручной ввод по протоколу анализа",
      "Анализ протоколу боюнча кол менен киргизүү",
      "Manual entry from the analysis record",
    ),
    empty: t(
      "Измерений пока нет",
      "Өлчөөлөр азырынча жок",
      "No measurements yet",
    ),
    add: t("Добавить измерение", "Өлчөө кошуу", "Add measurement"),
    edit: t("Редактировать измерение", "Өлчөөнү оңдоо", "Edit measurement"),
    remove: t("Удалить измерение", "Өлчөөнү өчүрүү", "Delete measurement"),
    confirm: t(
      "Удалить это измерение из образца?",
      "Бул өлчөөнү үлгүдөн өчүрөсүзбү?",
      "Delete this measurement from the sample?",
    ),
    analyte: t("Показатель", "Көрсөткүч", "Analyte"),
    qualifier: t("Тип значения", "Маанинин түрү", "Value qualifier"),
    value: t("Значение", "Маани", "Value"),
    unit: t("Единица", "Бирдик", "Unit"),
    method: t("Методика", "Ыкма", "Method"),
    date: t("Время измерения", "Өлчөө убактысы", "Measured at"),
    dateForm: t(
      "Время измерения · Бишкек",
      "Өлчөө убактысы · Бишкек",
      "Measured at · Bishkek",
    ),
    notes: t("Комментарий", "Комментарий", "Notes"),
    save: t("Сохранить измерение", "Өлчөөнү сактоо", "Save measurement"),
    saving: t("Сохранение…", "Сакталууда…", "Saving…"),
    cancel: t("Отмена", "Жокко чыгаруу", "Cancel"),
    close: t("Закрыть", "Жабуу", "Close"),
    retry: t("Повторить", "Кайталоо", "Retry"),
    loading: t(
      "Загрузка измерений…",
      "Өлчөөлөр жүктөлүүдө…",
      "Loading measurements…",
    ),
    saved: t("Измерение сохранено", "Өлчөө сакталды", "Measurement saved"),
    removed: t("Измерение удалено", "Өлчөө өчүрүлдү", "Measurement deleted"),
    invalid: t(
      "Введите числовое значение и заполните обязательные поля.",
      "Сандык маани киргизип, милдеттүү талааларды толтуруңуз.",
      "Enter a numeric value and complete the required fields.",
    ),
    failure: t(
      "Не удалось сохранить измерение",
      "Өлчөө сакталган жок",
      "Could not save the measurement",
    ),
    loadError: t(
      "Не удалось загрузить результаты",
      "Натыйжалар жүктөлгөн жок",
      "Could not load measurements",
    ),
    readOnly: t(
      "Ввод доступен лаборатории после приёмки образца.",
      "Маалыматты үлгү кабыл алынгандан кийин лаборатория киргизет.",
      "Laboratory staff can enter measurements after sample intake.",
    ),
    draft: t("Без утверждения", "Бекитиле элек", "Unapproved"),
    approved: t("Утверждено", "Бекитилди", "Approved"),
    discard: t(
      "Закрыть форму без сохранения изменений?",
      "Өзгөртүүлөрдү сактабай форманы жабасызбы?",
      "Close the form and discard changes?",
    ),
  };
}

const qualifierSymbols = {
  equals: "",
  "less-than": "<",
  "greater-than": ">",
} as const;
const locale = { ru: "ru-KG", ky: "ky-KG", en: "en" } as const;

function localTime(value: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(value))
    .replace(" ", "T");
}

function MeasurementForm({
  entry,
  language,
  save,
  close,
}: {
  entry: Measurement | null;
  language: Language;
  save: (input: MeasurementInput) => Promise<void>;
  close: () => void;
}) {
  const t = text(language);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [defaultTime] = useState(() =>
    localTime(entry?.measuredAt ?? new Date().toISOString()),
  );

  useEffect(() => {
    const current = dialog.current;
    if (!current || current.open) return;
    current.showModal();
    return () => current.close();
  }, []);

  function dismiss() {
    if (busy || (dirty && !window.confirm(t.discard))) return;
    dialog.current?.close();
    close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const get = (name: string) => String(data.get(name) ?? "").trim();
    const analyte = get("analyte");
    const raw = get("value");
    const value = Number(raw.replace(",", "."));
    const unit = get("unit");
    const method = get("method");
    const time = get("measuredAt");
    const measuredAt =
      time === defaultTime && entry
        ? new Date(entry.measuredAt)
        : new Date(time + ":00+06:00");
    const qualifier = measurementQualifiers.find(
      (item) => item === get("qualifier"),
    );
    if (
      !analyte ||
      !unit ||
      !method ||
      !/^[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:e[-+]?\d+)?$/i.test(raw) ||
      !Number.isFinite(value) ||
      !Number.isFinite(measuredAt.getTime())
    ) {
      setError(t.invalid);
      return;
    }

    setError("");
    setBusy(true);
    try {
      await save({
        analyte,
        value,
        unit,
        method,
        measuredAt: measuredAt.toISOString(),
        qualifier,
        notes: get("notes") || undefined,
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t.failure);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      className={styles.dialog}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <form
        className={styles.form}
        onSubmit={submit}
        onChange={() => setDirty(true)}
      >
        <header>
          <h3 id={id}>{entry ? t.edit : t.add}</h3>
          <button
            type="button"
            className="icon-button"
            aria-label={t.close}
            onClick={dismiss}
            disabled={busy}
          >
            <X size={18} />
          </button>
        </header>
        <fieldset disabled={busy}>
          <label className={styles.full}>
            {t.analyte}
            <input
              name="analyte"
              defaultValue={entry?.analyte}
              required
              maxLength={120}
            />
          </label>
          <label>
            {t.qualifier}
            <select
              name="qualifier"
              defaultValue={entry?.qualifier ?? "equals"}
            >
              {measurementQualifiers.map((qualifier) => (
                <option key={qualifier} value={qualifier}>
                  {qualifierSymbols[qualifier] || "="}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.value}
            <input
              name="value"
              defaultValue={entry?.value}
              inputMode="decimal"
              maxLength={40}
              required
            />
          </label>
          <label>
            {t.unit}
            <input
              name="unit"
              defaultValue={entry?.unit}
              required
              maxLength={32}
            />
          </label>
          <label>
            {t.dateForm}
            <input
              name="measuredAt"
              type="datetime-local"
              defaultValue={defaultTime}
              required
            />
          </label>
          <label className={styles.full}>
            {t.method}
            <input
              name="method"
              defaultValue={entry?.method}
              required
              maxLength={160}
            />
          </label>
          <label className={styles.full}>
            {t.notes}
            <textarea
              name="notes"
              rows={2}
              defaultValue={entry?.notes}
              maxLength={2000}
            />
          </label>
          {error && (
            <p className={`${styles.failure} ${styles.full}`} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer>
          <button
            type="button"
            className="button button-secondary"
            onClick={dismiss}
            disabled={busy}
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={busy}
          >
            {busy ? t.saving : t.save}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

export function SampleMeasurements({
  sample,
  scope,
  language,
}: {
  sample: Sample;
  scope: Scope;
  language: Language;
}) {
  const t = text(language);
  const id = useId();
  const client = useQueryClient();
  const [form, setForm] = useState<Measurement | null | undefined>(undefined);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const key = [
    "measurements",
    scope.organizationId,
    sample.id,
    scope.role,
    scope.customerId,
  ] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: () => repository.listMeasurements(scope, sample.id),
  });
  const editable =
    !sample.archivedAt && canWriteMeasurements(scope.role, sample.status);
  const approved = ["approved", "report-generated", "delivered"].includes(
    sample.status,
  );
  const number = new Intl.NumberFormat(locale[language], {
    maximumFractionDigits: 20,
  });
  const scientific = new Intl.NumberFormat(locale[language], {
    notation: "scientific",
    maximumSignificantDigits: 16,
  });
  const date = new Intl.DateTimeFormat(locale[language], {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });

  async function refresh() {
    await client.invalidateQueries({
      queryKey: ["measurements", scope.organizationId, sample.id],
    });
  }

  async function save(input: MeasurementInput) {
    if (form)
      await repository.updateMeasurement(scope, sample.id, form.id, input);
    else await repository.createMeasurement(scope, sample.id, input);
    await refresh();
    setStatus(t.saved);
    setForm(undefined);
  }

  async function remove(entry: Measurement) {
    if (removing || !window.confirm(t.confirm)) return;
    setStatus("");
    setError("");
    setRemoving(true);
    try {
      await repository.removeMeasurement(scope, sample.id, entry.id);
      await refresh();
      setStatus(t.removed);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t.failure);
    } finally {
      setRemoving(false);
    }
  }

  function open(entry: Measurement | null) {
    setStatus("");
    setError("");
    setForm(entry);
  }

  const entries = query.data ?? [];

  return (
    <section className={`panel ${styles.panel}`} aria-labelledby={id}>
      <header className={styles.header}>
        <div className={styles.title}>
          <div className={styles.icon}>
            <FlaskConical size={19} />
          </div>
          <div>
            <h2 id={id}>{t.title}</h2>
            <p>{t.source}</p>
          </div>
        </div>
        {editable && (
          <button
            type="button"
            className="button button-primary"
            onClick={() => open(null)}
            disabled={query.isPending || query.isError}
          >
            <Plus size={17} />
            {t.add}
          </button>
        )}
      </header>
      {status && (
        <p className={styles.success} role="status">
          {status}
        </p>
      )}
      {error && (
        <p className={styles.failure} role="alert">
          {error}
        </p>
      )}
      {query.isPending ? (
        <p className={styles.message} role="status">
          {t.loading}
        </p>
      ) : query.isError ? (
        <div className={styles.message}>
          <p role="alert">{query.error?.message ?? t.loadError}</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void query.refetch()}
          >
            {t.retry}
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className={styles.message}>
          <p>{t.empty}</p>
          {!editable && <small>{t.readOnly}</small>}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t.analyte}</th>
                <th scope="col">{t.value}</th>
                <th scope="col">{t.method}</th>
                <th scope="col">{t.date}</th>
                {editable && <th aria-label={t.edit} scope="col" />}
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <th scope="row">
                    {entry.analyte}
                    {entry.notes && <small>{entry.notes}</small>}
                  </th>
                  <td className={styles.value}>
                    {qualifierSymbols[entry.qualifier ?? "equals"]}
                    {(entry.value && Math.abs(entry.value) < 1e-9
                      ? scientific
                      : number
                    ).format(entry.value)}{" "}
                    {entry.unit}
                  </td>
                  <td>{entry.method}</td>
                  <td>
                    <time dateTime={entry.measuredAt}>
                      {date.format(new Date(entry.measuredAt))}
                    </time>
                    <small>{approved ? t.approved : t.draft}</small>
                  </td>
                  {editable && (
                    <td>
                      <div className={styles.actions}>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`${t.edit} · ${entry.analyte}`}
                          onClick={() => open(entry)}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`${t.remove} · ${entry.analyte}`}
                          onClick={() => void remove(entry)}
                          disabled={removing}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form !== undefined && editable && (
        <MeasurementForm
          key={form?.id ?? "new"}
          entry={form}
          language={language}
          close={() => setForm(undefined)}
          save={save}
        />
      )}
    </section>
  );
}
