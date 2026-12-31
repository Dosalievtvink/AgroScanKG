"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  canCreateFieldReports,
  canReadFieldReports,
  type Field,
  type Scope,
} from "@/domain";
import type { Language } from "@/locales/messages";
import { useWorkspace } from "@/providers/workspace";
import { repository } from "@/repositories";
import { reportDate, reportText } from "./report-text";
import styles from "./reports.module.css";

const pageSize = 12;

function ReportForm({
  scope,
  fields,
  language,
  close,
}: {
  scope: Scope;
  fields: Field[];
  language: Language;
  close: () => void;
}) {
  const t = reportText(language);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const client = useQueryClient();
  const [fieldId, setField] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const results = useQuery({
    queryKey: [
      "approved-results",
      scope.organizationId,
      fieldId,
      scope.role,
      scope.customerId,
    ],
    queryFn: () => repository.listApprovedResults(scope, fieldId),
    enabled: !!fieldId,
  });

  useEffect(() => {
    const current = dialog.current;
    if (!current || current.open) return;
    current.showModal();
    return () => current.close();
  }, []);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !fieldId || !results.data?.length) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const title = value("title");
    const notes = value("notes");
    const limitations = value("limitations");
    setBusy(true);
    setError("");
    try {
      const report = await repository.createFieldReport(scope, fieldId, {
        title,
        notes: notes || undefined,
        limitations: limitations || undefined,
      });
      await client.invalidateQueries({
        queryKey: ["field-reports", scope.organizationId],
      });
      await client.invalidateQueries({
        queryKey: ["workspace", scope.organizationId],
      });
      close();
      router.push(`/reports/${report.id}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t.error);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={generate} className={styles.form}>
        <header className={styles.dialogHeader}>
          <h2 id={id}>{t.create}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t.close}
            onClick={close}
            disabled={busy}
          >
            <X size={18} />
          </button>
        </header>
        <fieldset disabled={busy}>
          <p className={styles.muted}>{t.snapshot}</p>
          <label>
            {t.field}
            <select
              name="fieldId"
              required
              value={fieldId}
              onChange={(event) => {
                setField(event.target.value);
                setError("");
              }}
            >
              <option value="">{t.chooseField}</option>
              {[...fields]
                .sort((left, right) => left.name.localeCompare(right.name))
                .map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.name}
                  </option>
                ))}
            </select>
          </label>
          {fieldId && (
            <p className={styles.muted} role="status">
              {results.isPending
                ? t.loading
                : results.isError
                  ? results.error.message
                  : results.data.length
                    ? `${t.validated} ${results.data.length}`
                    : t.noApproved}
            </p>
          )}
          <label>
            {t.reportName}
            <input name="title" required maxLength={160} />
          </label>
          <label>
            {t.notes}
            <textarea name="notes" rows={2} maxLength={2000} />
          </label>
          <label>
            {t.scope}
            <textarea name="limitations" rows={2} maxLength={2000} />
          </label>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className={styles.dialogFooter}>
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
            disabled={busy || !results.data?.length}
          >
            {busy ? t.generating : t.generate}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

function ReportRegistry({
  scope,
  fields,
  language,
}: {
  scope: Scope;
  fields: Field[];
  language: Language;
}) {
  const t = reportText(language);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [create, setCreate] = useState(false);
  const reports = useQuery({
    queryKey: [
      "field-reports",
      scope.organizationId,
      scope.role,
      scope.customerId,
    ],
    queryFn: () => repository.listFieldReports(scope),
  });
  const needle = query.trim().toLowerCase();
  const filtered = (reports.data ?? []).filter((report) =>
    [
      report.title,
      report.number,
      report.field.name,
      report.field.code,
      report.farm.name,
      report.customerName,
    ].some((value) => value?.toLowerCase().includes(needle)),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(pages - 1, page);
  const shown = filtered.slice(current * pageSize, (current + 1) * pageSize);

  return (
    <article className={styles.layout}>
      <header className={styles.heading}>
        <div className={styles.headingTitle}>
          <div className={styles.icon}>
            <FileText size={23} />
          </div>
          <div>
            <h1>{t.title}</h1>
            <p>{t.description}</p>
          </div>
        </div>
        {canCreateFieldReports(scope.role) && (
          <button
            type="button"
            className="button button-primary"
            onClick={() => setCreate(true)}
            disabled={!fields.length}
          >
            <Plus size={17} />
            {t.create}
          </button>
        )}
      </header>
      <section
        className={`panel ${styles.presentationExample}`}
        aria-label="Демонстрационные отчёты"
      >
        <details>
          <summary>DEMO · Чуйская долина · поле FLD-1-001</summary>
          <p>
            Контур поля, утверждённые показатели NPK и pH, заключение и
            рекомендации агронома.
          </p>
          <iframe
            title="Просмотр DEMO-отчёта AgroScanKG"
            src="/showcase/AgroScanKG-DEMO-Chuy.pdf"
            loading="lazy"
          />
          <a
            className="button button-secondary"
            href="/showcase/AgroScanKG-DEMO-Chuy.pdf"
          >
            Открыть DEMO-отчёт (PDF)
          </a>
        </details>
      </section>
      {reports.isPending ? (
        <div className={`panel ${styles.panel}`} role="status">
          {t.loading}
        </div>
      ) : reports.isError ? (
        <div className={`panel ${styles.panel}`}>
          <p role="alert">{reports.error.message}</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void reports.refetch()}
          >
            {t.retry}
          </button>
        </div>
      ) : (
        <section className={`panel ${styles.registry}`} aria-label={t.title}>
          <div className={styles.filters}>
            <label className={styles.search}>
              <Search size={17} />
              <input
                type="search"
                value={query}
                aria-label={t.search}
                placeholder={t.search}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <span>{filtered.length}</span>
          </div>
          {shown.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{t.reportName}</th>
                    <th scope="col">{t.field}</th>
                    <th scope="col">{t.samples}</th>
                    <th scope="col">{t.reportDate}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((report) => (
                    <tr key={report.id}>
                      <th scope="row">
                        <Link href={`/reports/${report.id}`}>
                          {report.title} <ArrowRight size={14} />
                        </Link>
                        <small>
                          {report.number} · {t.version} {report.version}
                        </small>
                      </th>
                      <td>
                        {report.field.name}
                        <small>{report.farm.name}</small>
                      </td>
                      <td>{report.samples.length}</td>
                      <td>{reportDate(report.createdAt, language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p
              className={`${styles.empty} ${needle ? "" : styles.presentationEmpty}`}
            >
              {needle ? t.noMatches : t.empty}
            </p>
          )}
          {pages > 1 && (
            <div className={styles.paging}>
              <button
                type="button"
                className="icon-button"
                onClick={() => setPage(current - 1)}
                disabled={!current}
                aria-label={t.previous}
              >
                <ChevronLeft size={17} />
              </button>
              <span>
                {current + 1} / {pages}
              </span>
              <button
                type="button"
                className="icon-button"
                onClick={() => setPage(current + 1)}
                disabled={current + 1 >= pages}
                aria-label={t.next}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
        </section>
      )}
      {create && canCreateFieldReports(scope.role) && (
        <ReportForm
          scope={scope}
          fields={fields}
          language={language}
          close={() => setCreate(false)}
        />
      )}
    </article>
  );
}

export function ReportsPage() {
  const { data, scope, language, loading } = useWorkspace();
  const t = reportText(language);
  if (loading) return <p role="status">{t.loading}</p>;
  if (!canReadFieldReports(scope.role))
    return (
      <div className={`panel ${styles.panel}`}>
        <h1>{t.title}</h1>
        <p>{t.denied}</p>
      </div>
    );
  return (
    <ReportRegistry
      key={`${scope.organizationId}/${scope.role}`}
      scope={scope}
      fields={data.fields.filter((field) => !field.archivedAt)}
      language={language}
    />
  );
}
