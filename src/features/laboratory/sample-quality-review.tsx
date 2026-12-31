"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, RotateCcw, ShieldCheck, X } from "lucide-react";
import {
  canApproveMeasurements,
  nextQualityDecisions,
  sameMeasurementRevision,
  type QualityDecision,
  type QualityReviewInput,
  type Sample,
  type Scope,
} from "@/domain";
import { choose, roleLabel, type Language } from "@/locales/messages";
import { repository } from "@/repositories";
import base from "./measurements.module.css";
import styles from "./quality-review.module.css";

const locale = { ru: "ru-KG", ky: "ky-KG", en: "en" } as const;
const snapshotQualifiers = {
  equals: "",
  "less-than": "<",
  "greater-than": ">",
} as const;

function text(language: Language) {
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  return {
    title: t("Контроль качества", "Сапатты көзөмөлдөө", "Quality control"),
    subtitle: t(
      "Проверка и утверждение результатов образца",
      "Үлгүнүн натыйжаларын текшерүү жана бекитүү",
      "Review and approval of sample results",
    ),
    history: t("История решений", "Чечимдердин тарыхы", "Decision history"),
    empty: t(
      "По этому образцу решений пока нет",
      "Бул үлгү боюнча чечимдер азырынча жок",
      "No decisions for this sample yet",
    ),
    load: t("Загрузка истории…", "Тарых жүктөлүүдө…", "Loading decisions…"),
    failure: t(
      "Не удалось сохранить решение",
      "Чечим сакталган жок",
      "Could not save the decision",
    ),
    retry: t("Повторить", "Кайталоо", "Retry"),
    saved: t("Решение записано", "Чечим жазылды", "Decision recorded"),
    reviewer: t("ФИО проверяющего", "Текшерүүчүнүн аты-жөнү", "Reviewer name"),
    reason: t("Основание решения", "Чечимдин негизи", "Reason for decision"),
    notes: t("Комментарий", "Комментарий", "Notes"),
    cancel: t("Отмена", "Жокко чыгаруу", "Cancel"),
    close: t("Закрыть", "Жабуу", "Close"),
    confirm: t("Подтвердить решение", "Чечимди ырастоо", "Confirm decision"),
    saving: t("Сохранение…", "Сакталууда…", "Saving…"),
    invalid: t(
      "Укажите имя проверяющего и основание для этого решения.",
      "Текшерүүчүнүн аты-жөнүн жана чечимдин негизин жазыңыз.",
      "Enter the reviewer name and reason for this decision.",
    ),
    waiting: t(
      "Образец должен перейти на контроль качества. После этого можно проверить результаты.",
      "Үлгү сапатты көзөмөлдөө баскычына өтүшү керек. Андан кийин натыйжаларды текшерүүгө болот.",
      "Move the sample to quality review before checking its results.",
    ),
    noResults: t(
      "Добавьте хотя бы одно измерение, чтобы зафиксировать проверку.",
      "Текшерүүнү жазуу үчүн жок дегенде бир өлчөө кошуңуз.",
      "Add at least one measurement before recording the check.",
    ),
    needsCheck: t(
      "Зафиксируйте проверку текущего набора измерений перед утверждением.",
      "Бекитүүдөн мурда учурдагы өлчөөлөрдү текшерүүнү жазыңыз.",
      "Record a check of the current measurements before approval.",
    ),
    changed: t(
      "Измерения изменились после проверки. Проверьте обновлённые результаты.",
      "Текшерүүдөн кийин өлчөөлөр өзгөрдү. Жаңыртылган натыйжаларды текшериңиз.",
      "The measurements changed after the check. Review the updated results.",
    ),
    checked: t(
      "Текущий набор измерений проверен и готов к утверждению.",
      "Учурдагы өлчөөлөр текшерилди жана бекитүүгө даяр.",
      "The current measurements have been checked and are ready for approval.",
    ),
    anotherReviewer: t(
      "Текущие измерения проверены. Для утверждения нужен другой сотрудник с правом утверждения.",
      "Учурдагы өлчөөлөр текшерилди. Бекитүү укугу бар башка кызматкер керек.",
      "The measurements have been checked. Approval requires a different authorized reviewer.",
    ),
    approved: t(
      "Утверждённый набор защищён от правок. Для исправления создаётся новая ревизия.",
      "Бекитилген өлчөөлөр түзөтүүдөн корголот. Оңдоо үчүн жаңы ревизия түзүлөт.",
      "Approved results are locked. Corrections start a new revision.",
    ),
    rejected: t(
      "Результаты отклонены. Основание сохранено в истории.",
      "Натыйжалар четке кагылды. Негизи тарыхта сакталды.",
      "The results were rejected. The reason is saved in the history.",
    ),
    checkingLabel: t("На проверке", "Текшерилүүдө", "In review"),
    pendingLabel: t(
      "Ожидает проверки",
      "Текшерүүнү күтүүдө",
      "Awaiting review",
    ),
    checkedLabel: t("Проверено", "Текшерилди", "Checked"),
    approvedLabel: t("Утверждено", "Бекитилди", "Approved"),
    rejectedLabel: t("Отклонено", "Четке кагылды", "Rejected"),
    revisionLabel: t("На повторном анализе", "Кайра анализде", "In revision"),
    snapshot: t(
      "Измерения на момент решения",
      "Чечим учурундагы өлчөөлөр",
      "Measurements at the time of decision",
    ),
    action: {
      checked: t("Отметить проверку", "Текшерүүнү белгилөө", "Record check"),
      approved: t(
        "Утвердить результаты",
        "Натыйжаларды бекитүү",
        "Approve results",
      ),
      returned: t(
        "Вернуть на доработку",
        "Кайра иштөөгө кайтаруу",
        "Return for corrections",
      ),
      rejected: t(
        "Отклонить результаты",
        "Натыйжаларды четке кагуу",
        "Reject results",
      ),
      "revision-requested": t(
        "Запросить исправление",
        "Оңдоону сурануу",
        "Request revision",
      ),
    } satisfies Record<QualityDecision, string>,
    event: {
      checked: t(
        "Проверка зафиксирована",
        "Текшерүү жазылды",
        "Check recorded",
      ),
      approved: t(
        "Результаты утверждены",
        "Натыйжалар бекитилди",
        "Results approved",
      ),
      returned: t(
        "Результаты возвращены на доработку",
        "Натыйжалар кайра иштөөгө кайтарылды",
        "Results returned for corrections",
      ),
      rejected: t(
        "Результаты отклонены",
        "Натыйжалар четке кагылды",
        "Results rejected",
      ),
      "revision-requested": t(
        "Запрошено исправление",
        "Оңдоо суралды",
        "Revision requested",
      ),
    } satisfies Record<QualityDecision, string>,
    detail: {
      checked: t(
        "В журнале сохранится копия текущих измерений.",
        "Учурдагы өлчөөлөрдүн көчүрмөсү журналга сакталат.",
        "A copy of the current measurements will be saved in the history.",
      ),
      approved: t(
        "После утверждения измерения станут доступны для просмотра и будут защищены от изменения.",
        "Бекитилгенден кийин өлчөөлөрдү көрүүгө болот жана түзөтүүдөн корголот.",
        "Once approved, measurements are available for viewing and locked against changes.",
      ),
      returned: t(
        "Образец вернётся на этап анализа. Причина будет видна в журнале контроля качества.",
        "Үлгү кайра анализ баскычына өтөт. Себеби сапатты көзөмөлдөө журналында көрүнөт.",
        "The sample will return to analysis. The reason will appear in the quality review history.",
      ),
      rejected: t(
        "Образец перейдёт в статус «Отклонён». Причина будет видна в журнале контроля качества.",
        "Үлгү «Четке кагылды» абалына өтөт. Себеби журналда көрүнөт.",
        "The sample will move to Rejected. The reason will appear in the quality review history.",
      ),
      "revision-requested": t(
        "Образец вернётся на анализ. Предыдущие утверждённые значения сохранятся в истории.",
        "Үлгү кайра анализге өтөт. Мурда бекитилген маанилер тарыхта сакталат.",
        "The sample will return to analysis. Previously approved values will remain in the history.",
      ),
    } satisfies Record<QualityDecision, string>,
  };
}

const icons = {
  checked: ShieldCheck,
  approved: Check,
  returned: ChevronLeft,
  rejected: X,
  "revision-requested": RotateCcw,
};

function requiresReason(decision: QualityDecision) {
  return (
    decision === "returned" ||
    decision === "rejected" ||
    decision === "revision-requested"
  );
}

function QualityForm({
  decision,
  language,
  save,
  close,
}: {
  decision: QualityDecision;
  language: Language;
  save: (input: QualityReviewInput) => Promise<void>;
  close: () => void;
}) {
  const t = text(language);
  const element = useRef<HTMLDialogElement>(null);
  const id = useId();
  const required = requiresReason(decision);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = element.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const reviewer = String(fields.get("reviewer") ?? "").trim();
    const reason = String(fields.get("reason") ?? "").trim();
    if (reviewer.length < 2 || (required && reason.length < 3)) {
      setError(t.invalid);
      return;
    }
    setError("");
    setBusy(true);
    try {
      await save({ decision, reviewer, reason: reason || undefined });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t.failure);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={element}
      className={base.dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <form className={base.form} onSubmit={submit}>
        <header>
          <h3 id={id}>{t.action[decision]}</h3>
          <button
            className="icon-button"
            type="button"
            onClick={close}
            disabled={busy}
            aria-label={t.close}
          >
            <X size={17} />
          </button>
        </header>
        <fieldset disabled={busy}>
          <p className={`${base.full} ${styles.decisionText}`}>
            {t.detail[decision]}
          </p>
          <label className={base.full}>
            {t.reviewer}
            <input name="reviewer" required minLength={2} maxLength={120} />
          </label>
          <label className={base.full}>
            {required ? t.reason : t.notes}
            <textarea
              name="reason"
              minLength={required ? 3 : undefined}
              maxLength={2000}
              rows={3}
              required={required}
            />
          </label>
          {error && (
            <p className={`${base.full} ${base.failure}`} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer>
          <button
            type="button"
            className="button button-secondary"
            onClick={close}
            disabled={busy}
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={busy}
          >
            {busy ? t.saving : t.confirm}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

export function SampleQualityReview({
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
  const [form, setForm] = useState<QualityDecision | null>(null);
  const [status, setStatus] = useState("");
  const qualityKey = [
    "quality-reviews",
    scope.organizationId,
    sample.id,
  ] as const;
  const measurementKey = [
    "measurements",
    scope.organizationId,
    sample.id,
  ] as const;
  const reviews = useQuery({
    queryKey: [...qualityKey, scope.role, scope.customerId],
    queryFn: () => repository.listQualityReviews(scope, sample.id),
  });
  const measurementQuery = useQuery({
    queryKey: [...measurementKey, scope.role, scope.customerId],
    queryFn: () => repository.listMeasurements(scope, sample.id),
  });
  const history = reviews.data ?? [];
  const current = measurementQuery.data ?? [];
  const last = history[0];
  const checked =
    last?.decision === "checked" &&
    sameMeasurementRevision(current, last.measurements);
  const decisions = sample.archivedAt
    ? []
    : nextQualityDecisions(scope.role, sample.status);
  const conflictsWithApproval =
    decisions.includes("approved") && !canApproveMeasurements(scope, current);
  const approved = ["approved", "report-generated", "delivered"].includes(
    sample.status,
  );
  const rejected = sample.status === "rejected";
  const pending = sample.status === "quality-review";
  let chip = t.pendingLabel;
  let description = t.waiting;
  if (approved) {
    chip = t.approvedLabel;
    description = t.approved;
  } else if (rejected) {
    chip = t.rejectedLabel;
    description = t.rejected;
  } else if (pending) {
    chip = checked ? t.checkedLabel : t.checkingLabel;
    description = last?.decision === "checked" ? t.changed : t.needsCheck;
    if (!current.length) description = t.noResults;
    if (checked)
      description = conflictsWithApproval ? t.anotherReviewer : t.checked;
  } else if (
    last?.decision === "revision-requested" ||
    last?.decision === "returned"
  ) {
    chip = t.revisionLabel;
  }
  const needsLoad = reviews.isPending || measurementQuery.isPending;
  const error = reviews.error ?? measurementQuery.error;
  const formatDate = new Intl.DateTimeFormat(locale[language], {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bishkek",
  });
  const formatValue = new Intl.NumberFormat(locale[language], {
    maximumSignificantDigits: 16,
  });

  async function save(input: QualityReviewInput) {
    await repository.recordQualityReview(scope, sample.id, input);
    await Promise.all([
      client.invalidateQueries({ queryKey: qualityKey }),
      client.invalidateQueries({ queryKey: measurementKey }),
      client.invalidateQueries({
        queryKey: ["workspace", scope.organizationId],
      }),
    ]);
    setStatus(t.saved);
    setForm(null);
  }

  return (
    <section className={`panel ${base.panel}`} aria-labelledby={id}>
      <header className={base.header}>
        <div className={base.title}>
          <div className={base.icon}>
            <ShieldCheck size={19} />
          </div>
          <div>
            <h2 id={id}>{t.title}</h2>
            <p>{t.subtitle}</p>
          </div>
        </div>
        <span
          className={styles.chip}
          data-tone={
            approved || checked
              ? "approved"
              : pending || rejected
                ? "attention"
                : undefined
          }
        >
          {chip}
        </span>
      </header>
      {status && (
        <p className={base.success} role="status">
          {status}
        </p>
      )}
      {needsLoad ? (
        <p role="status" className={base.message}>
          {t.load}
        </p>
      ) : error ? (
        <div className={base.message}>
          <p role="alert">{error.message}</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              void Promise.all([reviews.refetch(), measurementQuery.refetch()]);
            }}
          >
            {t.retry}
          </button>
        </div>
      ) : (
        <>
          <div className={styles.summary}>
            <p>{description}</p>
            {decisions.length > 0 && (
              <div className={styles.actions}>
                {decisions.map((decision) => {
                  const Icon = icons[decision];
                  const disabled =
                    decision === "checked"
                      ? current.length === 0
                      : decision === "approved"
                        ? !checked || conflictsWithApproval
                        : false;
                  return (
                    <button
                      type="button"
                      key={decision}
                      disabled={disabled}
                      onClick={() => {
                        setStatus("");
                        setForm(decision);
                      }}
                      className={`button ${decision === "approved" || decision === "checked" ? "button-primary" : "button-secondary"} ${decision === "rejected" ? styles.negative : ""}`}
                    >
                      <Icon size={16} />
                      {t.action[decision]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className={styles.history}>
            <h3>{t.history}</h3>
            {!history.length ? (
              <p>{t.empty}</p>
            ) : (
              <ol>
                {history.map((event) => (
                  <li key={event.id}>
                    <div className={styles.eventHeader}>
                      <strong>{t.event[event.decision]}</strong>
                      <small>
                        {formatDate.format(new Date(event.createdAt))}
                      </small>
                    </div>
                    <small>
                      {event.reviewer} ·{" "}
                      {roleLabel(event.reviewerRole, language)}
                    </small>
                    {event.reason && <p>{event.reason}</p>}
                    {event.measurements.length > 0 && (
                      <details>
                        <summary>
                          {t.snapshot} ({event.measurements.length})
                        </summary>
                        <ul>
                          {event.measurements.map((entry) => (
                            <li key={entry.id}>
                              {entry.analyte} ·{" "}
                              {snapshotQualifiers[entry.qualifier ?? "equals"]}
                              {formatValue.format(entry.value)} {entry.unit} ·{" "}
                              {entry.method}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
      {form && decisions.includes(form) && (
        <QualityForm
          key={form}
          decision={form}
          language={language}
          close={() => setForm(null)}
          save={save}
        />
      )}
    </section>
  );
}
