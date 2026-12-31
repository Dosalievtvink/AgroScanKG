"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from "lucide-react";
import {
  canImportMeasurements,
  MeasurementImportError,
  type MeasurementImportIssue,
  type MeasurementImportRow,
  type Scope,
} from "@/domain";
import {
  commitWorkImport,
  listWorkImports,
  previewWorkImport,
} from "@/app/work/import-actions";
import { choose, roleLabel, type Language } from "@/locales/messages";
import { useWorkspace } from "@/providers/workspace";
import { useSettings } from "@/providers/settings";
import { repository } from "@/repositories";
import {
  autoMap,
  displayCell,
  importFields,
  importRows,
  mappingIssues,
  requiredImportFields,
  type ImportField,
  type ImportMapping,
  type MappingIssue,
} from "./import-mapping";
import {
  importTemplateCsv,
  parseImportFile,
  type ImportSource,
} from "./parsers";
import styles from "./import-page.module.css";

const pageSize = 20;
const locale = { ru: "ru-KG", ky: "ky-KG", en: "en" } as const;
const workPayloadLimit = 750_000;
type WorkTarget = {
  organization: string;
  actorId: string;
  instruments: { id: string; code: string; name: string }[];
};
type ImportTarget =
  { mode: "demo"; scope: Scope } | ({ mode: "work" } & WorkTarget);

function readWorkReply<T>(
  result:
    { ok: true; data: T } | { ok: false; message: string; rowNumber?: number },
) {
  if (result.ok) return result.data;
  if (result.rowNumber !== undefined)
    throw new MeasurementImportError({
      code: "invalid",
      rowNumber: result.rowNumber,
      message: result.message,
    });
  throw new Error(result.message);
}

function text(language: Language) {
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  return {
    title: t("Импорт результатов", "Натыйжаларды импорттоо", "Import results"),
    subtitle: t(
      "Загрузите таблицу, сопоставьте столбцы и проверьте измерения перед сохранением.",
      "Таблицаны жүктөп, мамычаларды дал келтирип, сактоодон мурда өлчөөлөрдү текшериңиз.",
      "Upload a spreadsheet, map its columns and validate measurements before saving.",
    ),
    denied: t(
      "Импорт доступен лабораторным специалистам и администраторам.",
      "Импорт лаборатория адистерине жана администраторлорго жеткиликтүү.",
      "Laboratory specialists and administrators can import data.",
    ),
    file: t("Файл результатов", "Натыйжалар файлы", "Results file"),
    fileHint: t(
      "CSV в UTF‑8 или первый лист XLSX. До 5 МБ и 2 000 строк.",
      "UTF‑8 CSV же XLSX файлынын биринчи барагы. 5 МБ жана 2 000 сапка чейин.",
      "UTF‑8 CSV or the first XLSX sheet. Up to 5 MB and 2,000 rows.",
    ),
    workRule: t(
      "В рабочую лабораторию можно загрузить измерения только для принятых проб до проверки качества.",
      "Иш лабораториясына өлчөөлөр сапат текшерүүсүнө чейин кабыл алынган үлгүлөр үчүн гана жүктөлөт.",
      "Measurements can be imported only for received samples awaiting quality review.",
    ),
    payloadLimit: t(
      "Сопоставленные данные превышают 750 КБ. Разделите файл на меньшие части.",
      "Дал келген маалыматтар 750 КБдан ашат. Файлды кичине бөлүктөргө бөлүңүз.",
      "The mapped data exceeds 750 KB. Split the file into smaller batches.",
    ),
    instrument: t(
      "Прибор для всей загрузки",
      "Жүктөм үчүн аспап",
      "Instrument for this import",
    ),
    noInstrument: t("Не указан", "Көрсөтүлгөн эмес", "Unspecified"),
    template: t(
      "Скачать шаблон CSV",
      "CSV үлгүсүн жүктөө",
      "Download CSV template",
    ),
    specification: t("Формат данных", "Маалыматтын форматы", "File layout"),
    rules: t(
      "Одна строка на измерение. Код образца должен существовать в текущей организации. Значение вводится точкой или запятой. Дата вида 2026-12-07T12:30 без смещения считается временем Бишкека.",
      "Ар бир сапта бир өлчөө. Үлгү коду учурдагы уюмда болушу керек. Маанини чекит же үтүр менен киргизиңиз. 2026-12-07T12:30 сыяктуу жылышы жок дата Бишкек убактысы деп эсептелет.",
      "Use one measurement per row. The sample code must exist in the current organization. A point or comma can mark decimals. Dates such as 2026-12-07T12:30 without an offset use Bishkek time.",
    ),
    qualifierHint: t(
      "Признак и комментарий необязательны. Допустимые признаки: =, < и >.",
      "Белги жана комментарий милдеттүү эмес. Уруксат берилген белгилер: =, < жана >.",
      "Qualifier and notes are optional. The allowed qualifiers are =, < and >.",
    ),
    reading: t("Читаем файл…", "Файл окулууда…", "Reading file…"),
    mapping: t(
      "Сопоставление столбцов",
      "Мамычаларды дал келтирүү",
      "Column mapping",
    ),
    mappingHelp: t(
      "Выберите столбец исходного файла для каждого поля.",
      "Ар бир талаа үчүн баштапкы файлдын мамычасын тандаңыз.",
      "Choose the source column for each field.",
    ),
    none: t("Выберите столбец", "Мамычаны тандаңыз", "Select a column"),
    optional: t("Не импортировать", "Импорттолбосун", "Do not import"),
    check: t("Проверить файл", "Файлды текшерүү", "Validate file"),
    checking: t(
      "Проверяем данные…",
      "Маалымат текшерилүүдө…",
      "Validating data…",
    ),
    preview: t(
      "Предпросмотр импорта",
      "Импортту алдын ала көрүү",
      "Import preview",
    ),
    row: t("Строка", "Сап", "Row"),
    answer: t("Проверка", "Текшерүү", "Validation"),
    pending: t("Ожидает проверки", "Текшерүүнү күтүүдө", "Awaiting validation"),
    valid: t("Готово", "Даяр", "Ready"),
    empty: t(
      "В файле нет строк с измерениями.",
      "Файлда өлчөө саптары жок.",
      "The file contains no measurement rows.",
    ),
    errors: t(
      "Только строки с ошибками",
      "Катасы бар саптар гана",
      "Only rows with errors",
    ),
    invalid: t(
      "Исправьте ошибки в файле или сопоставлении. Строки сохраняются одной операцией.",
      "Файлдагы же дал келтирүүдөгү каталарды оңдоңуз. Саптар бир операцияда сакталат.",
      "Fix the file or mapping errors. All rows are saved in one operation.",
    ),
    reviewed: t("Проверено строк", "Текшерилген саптар", "Rows validated"),
    previous: t("Предыдущая страница", "Мурунку барак", "Previous page"),
    next: t("Следующая страница", "Кийинки барак", "Next page"),
    import: t(
      "Импортировать результаты",
      "Натыйжаларды импорттоо",
      "Import results",
    ),
    confirm: t("Подтвердить импорт", "Импортту ырастоо", "Confirm import"),
    confirmText: t(
      "Результаты будут добавлены к образцам текущей организации.",
      "Натыйжалар учурдагы уюмдун үлгүлөрүнө кошулат.",
      "Results will be added to samples in the current organization.",
    ),
    saving: t("Сохранение…", "Сакталууда…", "Saving…"),
    cancel: t("Отмена", "Жокко чыгаруу", "Cancel"),
    close: t("Закрыть", "Жабуу", "Close"),
    retry: t("Повторить", "Кайталоо", "Retry"),
    saved: t("Импорт завершён", "Импорт аяктады", "Import complete"),
    inserted: t(
      "Добавлено измерений",
      "Кошулган өлчөөлөр",
      "Measurements added",
    ),
    history: t("Журнал импорта", "Импорт журналы", "Import history"),
    noHistory: t(
      "В этой организации ещё не было успешных импортов.",
      "Бул уюмда ийгиликтүү импорт али жок.",
      "No successful imports in this organization yet.",
    ),
    loading: t("Загрузка…", "Жүктөлүүдө…", "Loading…"),
    genericError: t(
      "Не удалось обработать файл",
      "Файлды иштетүү мүмкүн болгон жок",
      "Could not process the file",
    ),
    mappingErrors: {
      required: t("Обязательное поле", "Милдеттүү талаа", "Required field"),
      duplicate: t(
        "Столбец уже назначен",
        "Мамыча мурда дайындалган",
        "Column already assigned",
      ),
      "invalid-number": t(
        "Нужно числовое значение",
        "Сандык маани керек",
        "Numeric value required",
      ),
      "invalid-date": t("Некорректная дата", "Күн туура эмес", "Invalid date"),
      "invalid-qualifier": t(
        "Выберите =, < или >",
        "=, < же > тандаңыз",
        "Use =, < or >",
      ),
    } satisfies Record<MappingIssue["code"], string>,
    fields: {
      sampleCode: t("Код образца", "Үлгү коду", "Sample code"),
      analyte: t("Показатель", "Көрсөткүч", "Analyte"),
      value: t("Значение", "Маани", "Value"),
      unit: t("Единица", "Бирдик", "Unit"),
      method: t("Методика", "Ыкма", "Method"),
      measuredAt: t("Время измерения", "Өлчөө убактысы", "Measured at"),
      qualifier: t("Признак", "Белги", "Qualifier"),
      notes: t("Комментарий", "Комментарий", "Notes"),
    } satisfies Record<ImportField, string>,
  };
}

type Copy = ReturnType<typeof text>;
type PreviewIssue = { rowNumber?: number; message: string };
type Review = { valid: number; issues: MeasurementImportIssue[] };

function mappingMessage(issue: MappingIssue, t: Copy): PreviewIssue {
  return {
    rowNumber: issue.rowNumber,
    message: `${t.fields[issue.field]} · ${t.mappingErrors[issue.code]}`,
  };
}

function downloadTemplate() {
  const download = document.createElement("a");
  const href = URL.createObjectURL(
    new Blob([importTemplateCsv()], { type: "text/csv;charset=utf-8" }),
  );
  download.href = href;
  download.download = "agroscan-measurements-template.csv";
  download.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function ConfirmImport({
  t,
  count,
  fileName,
  busy,
  close,
  commit,
}: {
  t: Copy;
  count: number;
  fileName: string;
  busy: boolean;
  close: () => void;
  commit: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className={styles.dialogHeader}>
        <h2 id={id}>{t.confirm}</h2>
        <button
          type="button"
          className="icon-button"
          onClick={close}
          disabled={busy}
          aria-label={t.close}
        >
          <X size={17} />
        </button>
      </div>
      <p>{t.confirmText}</p>
      <strong>
        {fileName} · {t.reviewed} {count}
      </strong>
      <div className={styles.dialogFooter}>
        <button
          type="button"
          className="button button-secondary"
          onClick={close}
          disabled={busy}
        >
          {t.cancel}
        </button>
        <button
          type="button"
          className="button button-primary"
          onClick={commit}
          disabled={busy}
        >
          {busy ? t.saving : t.confirm}
        </button>
      </div>
    </dialog>
  );
}

function ImportWorkspace({
  target,
  language,
}: {
  target: ImportTarget;
  language: Language;
}) {
  const t = text(language);
  const client = useQueryClient();
  const [source, setSource] = useState<ImportSource | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [page, setPage] = useState(0);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [busy, setBusy] = useState<"read" | "preview" | "commit" | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [instrument, setInstrument] = useState("");
  const requestId = useRef<string | null>(null);
  const [failed, setFailed] = useState<PreviewIssue | null>(null);
  const [success, setSuccess] = useState<{
    fileName: string;
    inserted: number;
  } | null>(null);

  const work = target.mode === "work" ? target : null;
  const organization =
    target.mode === "work" ? target.organization : target.scope.organizationId;
  const journalKey =
    target.mode === "work"
      ? (["work-measurement-imports", organization, target.actorId] as const)
      : ([
          "measurement-imports",
          organization,
          target.scope.role,
          target.scope.customerId,
        ] as const);
  const journal = useQuery({
    queryKey: journalKey,
    queryFn: async () =>
      target.mode === "work"
        ? readWorkReply(await listWorkImports(organization))
        : repository.listMeasurementImports(target.scope),
  });
  const parsed = useMemo(
    () => (source && mapping ? importRows(source, mapping) : null),
    [source, mapping],
  );
  const missing = mapping ? mappingIssues(mapping) : [];
  const issues: PreviewIssue[] = [
    ...(source?.issues ?? []),
    ...(parsed?.issues.map((issue) => mappingMessage(issue, t)) ?? []),
    ...(review?.issues ?? []),
    ...(failed?.rowNumber ? [failed] : []),
  ];
  const rowIssues = new Map<number, string[]>();
  for (const issue of issues) {
    if (issue.rowNumber === undefined) continue;
    rowIssues.set(issue.rowNumber, [
      ...(rowIssues.get(issue.rowNumber) ?? []),
      issue.message,
    ]);
  }
  const entries =
    source?.rows.filter((row) => !onlyErrors || rowIssues.has(row.rowNumber)) ??
    [];
  const pages = Math.max(1, Math.ceil(entries.length / pageSize));
  const current = Math.min(page, pages - 1);
  const pageRows = entries.slice(current * pageSize, (current + 1) * pageSize);
  const formatDate = new Intl.DateTimeFormat(locale[language], {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bishkek",
  });
  const canCheck = Boolean(
    source?.rows.length && !missing.length && parsed && !busy,
  );
  const canCommit = Boolean(
    review &&
    review.valid === source?.rows.length &&
    !issues.length &&
    (!failed || (work && failed.rowNumber === undefined)) &&
    !busy &&
    !missing.length,
  );

  async function load(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || busy) return;
    setSource(null);
    setMapping(null);
    setReview(null);
    setFailed(null);
    setSuccess(null);
    requestId.current = null;
    setPage(0);
    setOnlyErrors(false);
    setBusy("read");
    try {
      const result = await parseImportFile(file);
      setSource(result);
      setMapping(autoMap(result.headers));
    } catch (failure) {
      setFailed({
        message: failure instanceof Error ? failure.message : t.genericError,
      });
    } finally {
      setBusy(null);
    }
  }

  function remap(field: ImportField, value: string) {
    setMapping((previous) =>
      previous
        ? { ...previous, [field]: value === "" ? null : Number(value) }
        : previous,
    );
    setReview(null);
    requestId.current = null;
    setFailed(null);
    setPage(0);
    setOnlyErrors(false);
  }

  function checkedPayload(rows: MeasurementImportRow[]) {
    if (
      new TextEncoder().encode(JSON.stringify(rows)).length > workPayloadLimit
    )
      throw new Error(t.payloadLimit);
    return rows;
  }

  async function check() {
    if (!canCheck || !parsed) return;
    setBusy("preview");
    setFailed(null);
    setReview(null);
    try {
      const result = parsed.rows.length
        ? target.mode === "work"
          ? readWorkReply(
              await previewWorkImport({
                organization,
                rows: checkedPayload(parsed.rows),
              }),
            )
          : await repository.previewMeasurementImport(target.scope, parsed.rows)
        : { valid: 0, issues: [] };
      setReview(result);
      const hasErrors = !!(
        source?.issues.length ||
        parsed.issues.length ||
        result.issues.length
      );
      const hasRowsWithErrors = [
        ...(source?.issues ?? []),
        ...parsed.issues,
        ...result.issues,
      ].some((issue) => issue.rowNumber !== undefined);
      setOnlyErrors(hasErrors && hasRowsWithErrors);
      setPage(0);
    } catch (failure) {
      setFailed({
        message: failure instanceof Error ? failure.message : t.genericError,
      });
    } finally {
      setBusy(null);
    }
  }

  async function commit() {
    if (!canCommit || !parsed || !source) return;
    setBusy("commit");
    setFailed(null);
    try {
      const result =
        target.mode === "work"
          ? readWorkReply(
              await commitWorkImport({
                organization,
                fileName: source.fileName,
                instrument: instrument || null,
                requestId: (requestId.current ??= crypto.randomUUID()),
                rows: checkedPayload(parsed.rows),
              }),
            )
          : await repository.importMeasurements(
              target.scope,
              parsed.rows,
              source.fileName,
            );
      await Promise.all([
        client.invalidateQueries({
          queryKey: ["measurements", organization],
        }),
        client.invalidateQueries({
          queryKey: journalKey,
        }),
      ]);
      setSuccess({ fileName: source.fileName, inserted: result.inserted });
      setSource(null);
      setMapping(null);
      setReview(null);
    } catch (failure) {
      const rowNumber =
        failure &&
        typeof failure === "object" &&
        "rowNumber" in failure &&
        typeof failure.rowNumber === "number"
          ? failure.rowNumber
          : undefined;
      setFailed({
        rowNumber,
        message: failure instanceof Error ? failure.message : t.genericError,
      });
      setOnlyErrors(rowNumber !== undefined);
      setPage(0);
    } finally {
      setConfirmation(false);
      setBusy(null);
    }
  }

  return (
    <div className={styles.layout}>
      <section
        className={`panel ${styles.panel}`}
        aria-labelledby="import-file"
      >
        <header className={styles.panelTitle}>
          <FileSpreadsheet size={20} />
          <div>
            <h2 id="import-file">{t.file}</h2>
            <p>{t.fileHint}</p>
          </div>
        </header>
        <div className={styles.fileActions}>
          <input
            type="file"
            name="results-file"
            aria-label={t.file}
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={!!busy}
            onChange={(event) => void load(event)}
          />
          <button
            type="button"
            className="button button-secondary"
            onClick={downloadTemplate}
          >
            <Download size={16} /> {t.template}
          </button>
        </div>
        <details className={styles.specification}>
          <summary>{t.specification}</summary>
          <p>{t.rules}</p>
          {work && <p>{t.workRule}</p>}
          <p>{t.qualifierHint}</p>
          <code>{importFields.join(", ")}</code>
        </details>
        {work && work.instruments.length > 0 && (
          <label className={styles.field}>
            <span>{t.instrument}</span>
            <select
              value={instrument}
              disabled={!!busy}
              onChange={(event) => {
                setInstrument(event.target.value);
                requestId.current = null;
              }}
            >
              <option value="">{t.noInstrument}</option>
              {work.instruments.map(({ id, code, name }) => (
                <option value={id} key={id}>
                  {code} · {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {busy === "read" && (
          <p className={styles.status} role="status">
            {t.reading}
          </p>
        )}
        {failed && (
          <p className={styles.failure} role="alert">
            {failed.rowNumber !== undefined &&
              `${t.row} ${failed.rowNumber} · `}
            {failed.message}
          </p>
        )}
        {success && (
          <div className={styles.success} role="status">
            <Check size={17} />
            <span>
              <strong>{t.saved}</strong> · {success.fileName} · {t.inserted}{" "}
              {success.inserted}
            </span>
          </div>
        )}
      </section>
      {source && mapping && (
        <>
          <section
            className={`panel ${styles.panel}`}
            aria-labelledby="import-mapping"
          >
            <header className={styles.panelTitle}>
              <ClipboardList size={20} />
              <div>
                <h2 id="import-mapping">{t.mapping}</h2>
                <p>{t.mappingHelp}</p>
              </div>
            </header>
            <div className={styles.mapping}>
              {importFields.map((field) => {
                const problem = missing.find((issue) => issue.field === field);
                return (
                  <label className={styles.field} key={field}>
                    <span>
                      {t.fields[field]}{" "}
                      {requiredImportFields.includes(field) && (
                        <span aria-hidden="true">*</span>
                      )}
                    </span>
                    <select
                      name={`map-${field}`}
                      value={mapping[field] ?? ""}
                      disabled={!!busy}
                      onChange={(event) => remap(field, event.target.value)}
                    >
                      <option value="">
                        {requiredImportFields.includes(field)
                          ? t.none
                          : t.optional}
                      </option>
                      {source.headers.map((header, index) => (
                        <option value={index} key={index}>
                          {header}
                        </option>
                      ))}
                    </select>
                    {problem && (
                      <small className={styles.fieldError}>
                        {t.mappingErrors[problem.code]}
                      </small>
                    )}
                  </label>
                );
              })}
            </div>
            <div className={styles.actionRow}>
              <span>
                {source.fileName} · {source.format.toUpperCase()}
              </span>
              <button
                type="button"
                className="button button-primary"
                disabled={!canCheck}
                onClick={() => void check()}
              >
                <Check size={16} />
                {busy === "preview" ? t.checking : t.check}
              </button>
            </div>
          </section>
          <section
            className={`panel ${styles.panel} ${styles.preview}`}
            aria-labelledby="import-preview"
          >
            <header className={styles.panelTitle}>
              <h2 id="import-preview">{t.preview}</h2>
              {review && (
                <strong>
                  {t.reviewed} {review.valid} / {source.rows.length}
                </strong>
              )}
            </header>
            {review && !!issues.length && (
              <p className={styles.failure} role="status">
                <CircleAlert size={16} />
                {t.invalid}
              </p>
            )}
            {issues
              .filter((issue) => issue.rowNumber === undefined)
              .map((issue, index) => (
                <p className={styles.failure} key={index}>
                  {issue.message}
                </p>
              ))}
            {source.rows.length === 0 ? (
              <p className={styles.status}>{t.empty}</p>
            ) : (
              <>
                {!!rowIssues.size && (
                  <label className={styles.errorFilter}>
                    <input
                      type="checkbox"
                      checked={onlyErrors}
                      onChange={(event) => {
                        setOnlyErrors(event.target.checked);
                        setPage(0);
                      }}
                    />
                    {t.errors}
                  </label>
                )}
                <div className={styles.tableWrap}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{t.row}</th>
                        <th scope="col">{t.fields.sampleCode}</th>
                        <th scope="col">{t.fields.analyte}</th>
                        <th scope="col">{t.fields.value}</th>
                        <th scope="col">{t.fields.method}</th>
                        <th scope="col">{t.answer}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((row) => {
                        const read = (field: ImportField) =>
                          mapping[field] === null
                            ? ""
                            : displayCell(row.cells[mapping[field]]);
                        const problems = rowIssues.get(row.rowNumber);
                        return (
                          <tr key={row.rowNumber}>
                            <th scope="row">{row.rowNumber}</th>
                            <td>{read("sampleCode") || "—"}</td>
                            <td>{read("analyte") || "—"}</td>
                            <td>
                              {[read("value"), read("unit")]
                                .filter(Boolean)
                                .join(" ") || "—"}
                            </td>
                            <td>
                              {read("method") || "—"}
                              <small>{read("measuredAt")}</small>
                            </td>
                            <td
                              className={
                                problems
                                  ? styles.fieldError
                                  : review
                                    ? styles.ok
                                    : undefined
                              }
                            >
                              {problems ? (
                                <ul>
                                  {problems.map((problem, index) => (
                                    <li key={index}>{problem}</li>
                                  ))}
                                </ul>
                              ) : review ? (
                                t.valid
                              ) : (
                                t.pending
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className={styles.actionRow}>
              <div className={styles.paging}>
                <button
                  type="button"
                  className="icon-button"
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                  aria-label={t.previous}
                >
                  <ChevronLeft size={18} />
                </button>
                <span>
                  {current + 1} / {pages}
                </span>
                <button
                  type="button"
                  className="icon-button"
                  disabled={current >= pages - 1}
                  onClick={() => setPage(current + 1)}
                  aria-label={t.next}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <button
                type="button"
                className="button button-primary"
                disabled={!canCommit}
                onClick={() => setConfirmation(true)}
              >
                <Upload size={16} />
                {t.import}
              </button>
            </div>
          </section>
        </>
      )}
      <section
        className={`panel ${styles.panel}`}
        aria-labelledby="import-history"
      >
        <header className={styles.panelTitle}>
          <ClipboardList size={20} />
          <h2 id="import-history">{t.history}</h2>
        </header>
        {journal.isPending ? (
          <p className={styles.status}>{t.loading}</p>
        ) : journal.isError ? (
          <div className={styles.failure}>
            <p role="alert">{journal.error.message}</p>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void journal.refetch()}
            >
              {t.retry}
            </button>
          </div>
        ) : journal.data.length === 0 ? (
          <p className={styles.status}>{t.noHistory}</p>
        ) : (
          <ul className={styles.history}>
            {journal.data.map((job) => (
              <li key={job.id}>
                <FileSpreadsheet size={17} />
                <div>
                  <strong>{job.fileName || t.file}</strong>
                  <small>
                    {roleLabel(job.operatorRole, language)} ·{" "}
                    {formatDate.format(new Date(job.createdAt))}
                  </small>
                </div>
                <span>
                  {t.inserted} {job.inserted}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {confirmation && source && review && (
        <ConfirmImport
          t={t}
          count={review.valid}
          fileName={source.fileName}
          busy={busy === "commit"}
          close={() => setConfirmation(false)}
          commit={() => void commit()}
        />
      )}
    </div>
  );
}

export function ImportPage() {
  const { scope, language, loading } = useWorkspace();
  const t = text(language);
  return (
    <article className={styles.layout}>
      <header className={styles.heading}>
        <div className={styles.headingIcon}>
          <Upload size={24} />
        </div>
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
      </header>
      {loading ? (
        <div className={`panel ${styles.panel}`}>
          <p role="status">{t.loading}</p>
        </div>
      ) : canImportMeasurements(scope.role) ? (
        <ImportWorkspace
          key={`${scope.organizationId}/${scope.role}`}
          target={{ mode: "demo", scope }}
          language={language}
        />
      ) : (
        <div className={`panel ${styles.panel}`}>
          <p>{t.denied}</p>
        </div>
      )}
    </article>
  );
}

export function WorkMeasurementImport(props: WorkTarget) {
  const language = useSettings((state) => state.language);
  const t = text(language);
  return (
    <article className={styles.layout}>
      <header className={styles.heading}>
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
      </header>
      <ImportWorkspace
        key={`${props.organization}/${props.actorId}`}
        target={{ mode: "work", ...props }}
        language={language}
      />
    </article>
  );
}
