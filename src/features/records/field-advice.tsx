"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { canCreateFieldReports, type Scope } from "@/domain";
import {
  recommendationInput,
  recommendationPriorities,
  sameRecommendationSources,
} from "@/domain/recommendations";
import { reportDate, reportText } from "@/features/reports/report-text";
import { choose, type Language } from "@/locales/messages";
import { repository } from "@/repositories";
import styles from "./records.module.css";

export function adviceText(language: Language) {
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  return {
    title: t(
      "Рекомендации агронома",
      "Агрономдун сунуштары",
      "Agronomist recommendations",
    ),
    conclusion: t(
      "Заключение агронома",
      "Агрономдун корутундусу",
      "Agronomist conclusion",
    ),
    problems: t(
      "Выявленные проблемы",
      "Аныкталган көйгөйлөр",
      "Identified issues",
    ),
    actions: t("Рекомендации", "Сунуштар", "Recommendations"),
    priority: t("Приоритет", "Артыкчылык", "Priority"),
    priorities: {
      low: t("Низкий", "Төмөн", "Low"),
      normal: t("Обычный", "Кадимки", "Normal"),
      high: t("Высокий", "Жогору", "High"),
    },
    save: t("Сохранить черновик", "Кара нусканы сактоо", "Save draft"),
    draft: t("Черновик сохранён", "Кара нуска сакталды", "Draft saved"),
    approve: t(
      "Утвердить рекомендации",
      "Сунуштарды бекитүү",
      "Approve recommendations",
    ),
    stale: t(
      "Состав утверждённых анализов изменился. Заключение требует повторной проверки перед включением в новый отчёт.",
      "Бекитилген анализдер өзгөрдү. Корутундуну жаңы отчётко кошуудан мурун кайра текшериңиз.",
      "Approved analyses have changed. Review the recommendation again before including it in a new report.",
    ),
  };
}

const signs = { equals: "", "less-than": "< ", "greater-than": "> " };

export function OrderReports({
  scope,
  orderId,
  language,
}: {
  scope: Scope;
  orderId: string;
  language: Language;
}) {
  const t = reportText(language);
  const query = useQuery({
    queryKey: [
      "field-reports",
      scope.organizationId,
      "order",
      scope.role,
      scope.customerId,
      orderId,
    ],
    queryFn: async () =>
      (await repository.listFieldReports(scope)).filter((report) =>
        report.samples.some(({ sample }) => sample.orderId === orderId),
      ),
  });
  return (
    <section aria-label={t.title} className={`panel ${styles.detailPanel}`}>
      <h2>{t.title}</h2>
      {query.isPending ? (
        <p>{t.loading}</p>
      ) : query.isError ? (
        <p role="alert">{query.error.message}</p>
      ) : query.data.length ? (
        <div className={styles.related}>
          {query.data.map((report) => (
            <Link key={report.id} href={`/reports/${report.id}`}>
              {report.number} · {report.title}
            </Link>
          ))}
        </div>
      ) : (
        <p>{t.noMatches}</p>
      )}
    </section>
  );
}

export function FieldAdvice({
  scope,
  fieldId,
  language,
}: {
  scope: Scope;
  fieldId: string;
  language: Language;
}) {
  const t = adviceText(language);
  const reports = reportText(language);
  const client = useQueryClient();
  const key = [
    "field-advice",
    scope.organizationId,
    scope.role,
    scope.customerId,
    fieldId,
  ] as const;
  const query = useQuery({
    queryKey: key,
    staleTime: 0,
    queryFn: async () => {
      const [advice, results, documents] = await Promise.all([
        repository.getFieldRecommendations(scope, fieldId),
        repository.listApprovedResults(scope, fieldId),
        repository.listFieldReports(scope, fieldId),
      ]);
      return { advice, results, documents };
    },
  });
  const mutation = useMutation({
    mutationFn: ({
      input,
      approval,
    }: {
      input: FormData;
      approval: boolean;
    }) => {
      const details = recommendationInput.parse(Object.fromEntries(input));
      return repository.saveFieldRecommendation(
        scope,
        fieldId,
        details,
        approval
          ? (query.data?.results.map(({ review }) => review.id) ?? [])
          : undefined,
      );
    },
    onSuccess: (advice) =>
      client.setQueryData(
        key,
        (prior: typeof query.data) => prior && { ...prior, advice },
      ),
    onError: () => void client.invalidateQueries({ queryKey: key }),
  });
  const { advice, results, documents } = query.data ?? {};
  const approved = advice?.approved;
  const current =
    approved &&
    sameRecommendationSources(
      approved.reviewIds,
      (results ?? []).map(({ review }) => review.id),
    );
  const draft = advice?.draft ?? approved;
  return (
    <section id="field-recommendations" className={`panel ${styles.detailPanel}`} aria-label={t.title}>
      <h2>{t.title}</h2>
      {query.isPending && <p>{reports.loading}</p>}
      {query.isError && <p role="alert">{query.error.message}</p>}
      {results && (
        <>
          <h3>{reports.validated}</h3>
          {results.length ? (
            results.map(({ sample, measurements }) => (
              <details key={sample.id}>
                <summary>
                  {sample.code} · {reportDate(sample.sampledAt, language)}
                </summary>
                <ul>
                  {measurements.map((measurement) => (
                    <li key={measurement.id}>
                      {measurement.analyte} ·{" "}
                      {signs[measurement.qualifier ?? "equals"]}
                      {measurement.value} {measurement.unit} ·{" "}
                      {measurement.method}
                    </li>
                  ))}
                </ul>
              </details>
            ))
          ) : (
            <p>{reports.noApproved}</p>
          )}
        </>
      )}
      {approved && (
        <div>
          <strong>
            {reports.approved} · {reportDate(approved.approvedAt, language)} ·{" "}
            {t.priorities[approved.priority]}
          </strong>
          {!current && <p>{t.stale}</p>}
          <p>{approved.conclusion}</p>
          {approved.problems && <p>{approved.problems}</p>}
          <p>{approved.actions}</p>
        </div>
      )}
      {query.data && canCreateFieldReports(scope.role) && (
        <form
          className={styles.adviceForm}
          onSubmit={(event) => {
            event.preventDefault();
            const submitter = (event.nativeEvent as SubmitEvent).submitter;
            mutation.mutate({
              input: new FormData(event.currentTarget),
              approval: submitter?.getAttribute("value") === "approve",
            });
          }}
        >
          <label>
            {t.conclusion}
            <textarea
              name="conclusion"
              defaultValue={draft?.conclusion}
              maxLength={2000}
              rows={2}
            />
          </label>
          <label>
            {t.problems}
            <textarea
              name="problems"
              defaultValue={draft?.problems}
              maxLength={2000}
              rows={2}
            />
          </label>
          <label>
            {t.actions}
            <textarea
              name="actions"
              defaultValue={draft?.actions}
              maxLength={3000}
              rows={3}
            />
          </label>
          <label>
            {t.priority}
            <select name="priority" defaultValue={draft?.priority ?? "normal"}>
              {recommendationPriorities.map((item) => (
                <option key={item} value={item}>
                  {t.priorities[item]}
                </option>
              ))}
            </select>
          </label>
          {mutation.isError && <p role="alert">{mutation.error.message}</p>}
          {advice?.draft && <p role="status">{t.draft}</p>}
          <div className={styles.adviceActions}>
            <button
              className="button button-secondary"
              value="draft"
              disabled={mutation.isPending}
            >
              {t.save}
            </button>
            <button
              className="button button-primary"
              value="approve"
              disabled={mutation.isPending || !results?.length}
            >
              {t.approve}
            </button>
          </div>
        </form>
      )}
      {documents && (
        <div>
          <h3>{reports.title}</h3>
          <div className={styles.related}>
            {documents.map((report) => (
              <Link key={report.id} href={`/reports/${report.id}`}>
                {report.number} · {report.title}
              </Link>
            ))}
            <Link href="/reports">{reports.title}</Link>
          </div>
        </div>
      )}
    </section>
  );
}
