"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Archive,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FlaskConical,
  LayoutGrid,
  List,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Search,
  Sprout,
  Users,
} from "lucide-react";
import {
  can,
  canReadMeasurements,
  canReadQualityReviews,
  calculateOrderTotal,
  type EntityKind,
  type Scope,
  type WorkspaceData,
} from "@/domain";
import { SampleMeasurements } from "@/features/laboratory/sample-measurements";
import { BoundaryEditor } from "@/features/gis/boundary-editor";
import { canReadFieldReports } from "@/domain/permissions";
import { FieldAdvice, OrderReports } from "./field-advice";
import { SampleQualityReview } from "@/features/laboratory/sample-quality-review";
import { roleLabel } from "@/locales/messages";
import { useWorkspace } from "@/providers/workspace";
import { locale, phrases, registry, statusText, type Language } from "./labels";
import {
  controls,
  optionsFor,
  initialValues,
  recordName,
  type RecordChange,
  type RecordEntity,
} from "./record-schema";
import { fieldSampleStatuses, RecordForm } from "./record-form";
import styles from "./records.module.css";

const summaryIcons = {
  customers: Users,
  farms: Sprout,
  fields: MapPin,
  orders: ClipboardList,
  samples: FlaskConical,
};

const pageSize = 12;

type Sort = "recent" | "alpha" | "new";

function currency(amount: number, language: Language) {
  return new Intl.NumberFormat(locale(language), {
    style: "currency",
    currency: "KGS",
  }).format(amount);
}

function date(value: string, language: Language) {
  return new Intl.DateTimeFormat(locale(language), {
    dateStyle: "medium",
    timeZone: "Asia/Bishkek",
  }).format(new Date(value));
}

function time(value: string, language: Language) {
  return new Intl.DateTimeFormat(locale(language), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bishkek",
  }).format(new Date(value));
}

function meta(record: RecordEntity, data: WorkspaceData, language: Language) {
  if ("items" in record) {
    const label = data.customers.find(
      (customer) => customer.id === record.customerId,
    )?.name;
    return [
      label,
      currency(calculateOrderTotal(record.items, record.discount), language),
    ];
  }
  if ("sampledAt" in record) {
    return [
      data.fields.find((field) => field.id === record.fieldId)?.name,
      statusText(record.type, language),
    ];
  }
  if ("crop" in record) {
    const area = new Intl.NumberFormat(locale(language), {
      maximumFractionDigits: 2,
    }).format(record.areaHa);
    return [
      data.farms.find((farm) => farm.id === record.farmId)?.name,
      `${record.crop} · ${area} ${language === "en" ? "ha" : "га"}`,
    ];
  }
  if ("type" in record)
    return [record.region, statusText(record.type, language)];
  return [record.region, record.company || record.email || record.phone];
}

function statusTone(status: string) {
  if (
    [
      "active",
      "surveyed",
      "confirmed",
      "ready",
      "approved",
      "delivered",
    ].includes(status)
  )
    return "positive";
  if (["archived", "inactive", "cancelled", "rejected"].includes(status))
    return "neutral";
  if (["new", "draft", "lead", "registered"].includes(status)) return "new";
  return "progress";
}

function Badge({
  record,
  language,
}: {
  record: RecordEntity;
  language: Language;
}) {
  return (
    <span className={styles.badge} data-tone={statusTone(record.status)}>
      {statusText(record.status, language)}
    </span>
  );
}

function csvCell(value: string) {
  return (
    '"' +
    (/^\s*[=+\-@\t\r]/.test(value) ? "'" : "") +
    value.replaceAll('"', '""') +
    '"'
  );
}

function exportRecords(
  kind: EntityKind,
  records: RecordEntity[],
  data: WorkspaceData,
  language: Language,
) {
  const header = [
    phrases.name[language],
    phrases.overview[language],
    phrases.type[language],
    phrases.status[language],
    phrases.changed[language],
  ];
  const rows = records.map((record) => {
    const [related, info] = meta(record, data, language);
    return [
      recordName(record),
      related ?? "",
      info ?? "",
      statusText(record.status, language),
      record.updatedAt,
    ];
  });
  const csv = [header, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `agroscan-${kind}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function match(
  record: RecordEntity,
  data: WorkspaceData,
  language: Language,
  value: string,
) {
  const secondary = meta(record, data, language);
  const attributes = [
    ...secondary,
    ...Object.values(record).filter(
      (entry): entry is string => typeof entry === "string",
    ),
    recordName(record),
    statusText(record.status, language),
  ];
  return (
    !value ||
    attributes.some((entry) =>
      entry?.toLocaleLowerCase(locale(language)).includes(value),
    )
  );
}

function relatedGroups(
  kind: EntityKind,
  record: RecordEntity,
  data: WorkspaceData,
) {
  const same = (recordId?: string) => record.id === recordId;
  switch (kind) {
    case "customers":
      return {
        farms: data.farms.filter((farm) => same(farm.customerId)),
        orders: data.orders.filter((order) => same(order.customerId)),
        samples: data.samples.filter((sample) => same(sample.customerId)),
      };
    case "farms":
      return {
        fields: data.fields.filter((field) => same(field.farmId)),
        samples: data.samples.filter((sample) => same(sample.farmId)),
        orders: data.orders.filter((order) => same(order.farmId)),
      };
    case "fields":
      return {
        samples: data.samples.filter((sample) => same(sample.fieldId)),
        orders: data.orders.filter((order) =>
          order.fieldIds.includes(record.id),
        ),
      };
    case "orders":
      return { samples: data.samples.filter((sample) => same(sample.orderId)) };
    case "samples":
      return {};
  }
}

function Detail({
  kind,
  record,
  data,
  language,
  scope,
  canSee,
}: {
  kind: EntityKind;
  record: RecordEntity;
  data: WorkspaceData;
  language: Language;
  scope: Scope;
  canSee: (target: EntityKind) => boolean;
}) {
  const values = initialValues(kind, record);
  const groups = Object.entries(relatedGroups(kind, record, data)) as [
    EntityKind,
    RecordEntity[],
  ][];
  return (
    <div className={styles.detailGrid}>
      <section className={`panel ${styles.detailPanel}`}>
        <h2>{phrases.overview[language]}</h2>
        <dl className={styles.details}>
          {controls(kind, record).map((control) => {
            const value = values[control.key];
            if (!value) return null;
            if (control.relation && !canSee(control.relation)) return null;
            const display =
              control.options || control.relation
                ? optionsFor(control, data, values, language).filter((entry) =>
                    value.split("|").includes(entry.value),
                  )
                : [];
            return (
              <div
                key={control.key}
                className={control.key === "notes" ? styles.full : undefined}
              >
                <dt>{phrases[control.key][language]}</dt>
                <dd>
                  {control.relation &&
                  display.length &&
                  control.type !== "multiple" ? (
                    <Link
                      href={`${registry[control.relation].path}/${display[0].value}`}
                    >
                      {display[0].label} <ArrowRight size={13} />
                    </Link>
                  ) : (
                    display.map((entry) => entry.label).join(", ") ||
                    (control.key === "status"
                      ? statusText(value, language)
                      : control.type === "datetime-local"
                        ? value.replace("T", " ")
                        : value)
                  )}
                </dd>
              </div>
            );
          })}
          <div>
            <dt>{phrases.created[language]}</dt>
            <dd>{date(record.createdAt, language)}</dd>
          </div>
          <div>
            <dt>{phrases.changed[language]}</dt>
            <dd>{date(record.updatedAt, language)}</dd>
          </div>
        </dl>
      </section>
      {"code" in record && "areaHa" in record ? (
        <>
          <BoundaryEditor
            key={record.id}
            field={record}
            scope={scope}
            language={language}
          />
          {(record.boundary ||
            (record.latitude != null && record.longitude != null)) && (
            <Link
              className="button button-secondary"
              href={`/gis?${new URLSearchParams({ field: record.id })}`}
            >
              <MapPin size={16} aria-hidden />
              {language === "ru"
                ? "Открыть поле на GIS-карте"
                : language === "ky"
                  ? "Талааны GIS картадан ачуу"
                  : "Open field on the GIS map"}
            </Link>
          )}
        </>
      ) : null}
      {kind === "fields" && canReadFieldReports(scope.role) && (
        <FieldAdvice
          key={`${scope.organizationId}:${scope.role}:${record.id}`}
          scope={scope}
          fieldId={record.id}
          language={language}
        />
      )}
      {"items" in record && (
        <section className={`panel ${styles.detailPanel}`}>
          <h2>{phrases.orderItems[language]}</h2>
          <div className={styles.related}>
            {record.items.map((item, index) => (
              <div className={styles.lineItem} key={`${item.name}-${index}`}>
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.quantity} × {currency(item.unitPrice, language)}
                  </small>
                </span>
                <strong>
                  {currency(item.quantity * item.unitPrice, language)}
                </strong>
              </div>
            ))}
            <div className={styles.lineTotal}>
              <span>{phrases.total[language]}</span>
              <strong>
                {currency(
                  calculateOrderTotal(record.items, record.discount),
                  language,
                )}
              </strong>
            </div>
          </div>
        </section>
      )}
      {kind === "orders" && canReadFieldReports(scope.role) && (
        <OrderReports scope={scope} orderId={record.id} language={language} />
      )}
      {"sampledAt" in record &&
        canReadMeasurements(scope.role, record.status) && (
          <SampleMeasurements
            sample={record}
            scope={scope}
            language={language}
          />
        )}
      {"sampledAt" in record && canReadQualityReviews(scope.role) && (
        <SampleQualityReview
          sample={record}
          scope={scope}
          language={language}
        />
      )}
      {"sampledAt" in record && !!record.statusHistory?.length && (
        <section className={`panel ${styles.detailPanel}`}>
          <h2>{phrases.timeline[language]}</h2>
          <ol className={styles.timeline}>
            {[...record.statusHistory].reverse().map((event, index) => (
              <li key={`${event.at}-${index}`}>
                <strong>{statusText(event.status, language)}</strong>
                <small>
                  {time(event.at, language)} · {roleLabel(event.role, language)}
                </small>
              </li>
            ))}
          </ol>
        </section>
      )}
      {groups
        .filter(([target]) => canSee(target))
        .map(([target, records]) => (
          <section key={target} className={`panel ${styles.detailPanel}`}>
            <h2>
              {registry[target].title[language]}{" "}
              <span className={styles.counter}>{records.length}</span>
            </h2>
            <div className={styles.related}>
              {records.length === 0 && (
                <p className={styles.muted}>{phrases.relatedEmpty[language]}</p>
              )}
              {records.map((entry) => (
                <Link
                  key={entry.id}
                  href={`${registry[target].path}/${entry.id}`}
                >
                  <span>{recordName(entry)}</span>
                  <Badge record={entry} language={language} />
                  <ArrowRight size={16} />
                </Link>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}

export function RecordsPage({
  kind,
  id,
  openNew = false,
  samplingPoint,
}: {
  kind: EntityKind;
  id?: string;
  openNew?: boolean;
  samplingPoint?: { field: string; latitude: string; longitude: string };
}) {
  const router = useRouter();
  const {
    data,
    scope,
    loading,
    error,
    refresh,
    language,
    create,
    update,
    remove,
  } = useWorkspace();
  const samplingField = data.fields.find(
    ({ id }) => id === samplingPoint?.field,
  );
  const samplingFarm = data.farms.find(
    ({ id }) => id === samplingField?.farmId,
  );
  const samplePrefill =
    samplingPoint && samplingField && samplingFarm
      ? {
          fieldId: samplingField.id,
          farmId: samplingFarm.id,
          customerId: samplingFarm.customerId,
          latitude: samplingPoint.latitude,
          longitude: samplingPoint.longitude,
          crop: samplingField.crop,
        }
      : undefined;
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"table" | "cards">("table");
  const [form, setForm] = useState<"new" | "edit" | null>(
    openNew ? "new" : null,
  );
  const [message, setMessage] = useState("");
  const [operationError, setOperationError] = useState("");
  const [archiveBusy, setArchiveBusy] = useState(false);
  const Icon = summaryIcons[kind];
  const route = registry[kind].path;
  const permissions = {
    read: can(scope.role, kind, "read"),
    create: can(scope.role, kind, "create"),
    update: can(scope.role, kind, "update"),
    remove: can(scope.role, kind, "remove"),
  };
  const entries: RecordEntity[] =
    kind === "fields" && !id
      ? data.fields.filter(
          (field) => field.status === "surveyed" && !field.archivedAt,
        )
      : data[kind];
  const record = id ? entries.find((entry) => entry.id === id) : undefined;
  const editable =
    permissions.update &&
    !record?.archivedAt &&
    (kind !== "samples" ||
      scope.role !== "field-specialist" ||
      !record ||
      fieldSampleStatuses.includes(record.status));
  const cleanQuery = query.trim().toLocaleLowerCase(locale(language));
  const filtered = entries.filter(
    (entry) =>
      (!status || entry.status === status) &&
      match(entry, data, language, cleanQuery),
  );
  filtered.sort((left, right) => {
    if (sort === "alpha")
      return recordName(left).localeCompare(
        recordName(right),
        locale(language),
      );
    return sort === "new"
      ? right.createdAt.localeCompare(left.createdAt)
      : right.updatedAt.localeCompare(left.updatedAt);
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const displayed = filtered.slice(
    current * pageSize,
    (current + 1) * pageSize,
  );
  const statusOptions = [...new Set(entries.map((entry) => entry.status))];
  const title = record ? recordName(record) : registry[kind].title[language];

  function close() {
    setForm(null);
    if (openNew) router.replace(route);
  }

  function open(mode: "new" | "edit") {
    setMessage("");
    setOperationError("");
    setForm(mode);
  }

  async function save(change: RecordChange) {
    if (form === "edit" && record) {
      await update(change.kind, record.id, change.input);
    } else {
      await create(change.kind, change.input);
      setQuery("");
      setStatus("");
      setPage(0);
    }
    setMessage(phrases.saved[language]);
    close();
  }

  async function archive() {
    if (
      !record ||
      archiveBusy ||
      !window.confirm(phrases.archiveText[language])
    )
      return;
    setArchiveBusy(true);
    setOperationError("");
    setMessage("");
    try {
      await remove(kind, record.id);
      setMessage(phrases.archived[language]);
    } catch (failure) {
      setOperationError(
        failure instanceof Error
          ? failure.message
          : phrases.updateError[language],
      );
    } finally {
      setArchiveBusy(false);
    }
  }

  return (
    <article className={styles.workspace}>
      {id && (
        <Link href={route} className={styles.back}>
          <ArrowLeft size={16} /> {phrases.back[language]}
        </Link>
      )}
      <header className={styles.heading}>
        <div className={styles.headingText}>
          <div className={styles.headingIcon}>
            <Icon size={24} strokeWidth={1.8} />
          </div>
          <div>
            <div className={styles.titleLine}>
              <h1>{title}</h1>
              {record ? (
                <Badge record={record} language={language} />
              ) : (
                permissions.read &&
                !loading && (
                  <span className={styles.counter}>{entries.length}</span>
                )
              )}
            </div>
            <p>
              {record
                ? meta(record, data, language).filter(Boolean).join(" · ")
                : registry[kind].description[language]}
            </p>
          </div>
        </div>
        {!loading && !error && permissions.read && (
          <div className={styles.actions}>
            {!id && kind === "fields" && (
              <Link className="button button-primary" href="/regions">
                {
                  {
                    ru: "Заявка на анализ",
                    ky: "Талдоого арыз",
                    en: "Request analysis",
                  }[language]
                }
              </Link>
            )}
            {record && kind === "orders" && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => window.print()}
              >
                <Printer size={16} /> {phrases.print[language]}
              </button>
            )}
            {record && permissions.remove && !record.archivedAt && (
              <button
                type="button"
                className="button button-secondary"
                onClick={archive}
                disabled={archiveBusy}
              >
                <Archive size={16} />
                {phrases.archive[language]}
              </button>
            )}
            {record && editable && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => open("edit")}
              >
                <Pencil size={16} />
                {phrases.edit[language]}
              </button>
            )}
            {!id && kind !== "fields" && permissions.create && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => open("new")}
              >
                <Plus size={18} />
                {registry[kind].create[language]}
              </button>
            )}
          </div>
        )}
      </header>
      <div className={styles.feedback} aria-live="polite">
        {message && <p className={styles.success}>{message}</p>}
        {operationError && (
          <p role="alert" className={styles.error}>
            {operationError}
          </p>
        )}
      </div>
      {loading ? (
        <div className={`panel ${styles.loading}`} aria-busy="true">
          <span />
          <span />
          <span />
        </div>
      ) : error ? (
        <div role="alert" className={`panel ${styles.empty}`}>
          <p>{error}</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void refresh()}
          >
            {phrases.retry[language]}
          </button>
        </div>
      ) : !permissions.read ? (
        <div className={`panel ${styles.empty}`}>
          <p>{phrases.denied[language]}</p>
        </div>
      ) : id ? (
        record ? (
          <Detail
            kind={kind}
            record={record}
            data={data}
            language={language}
            scope={scope}
            canSee={(target) => can(scope.role, target, "read")}
          />
        ) : (
          <div className={`panel ${styles.empty}`}>
            <p>{phrases.missing[language]}</p>
          </div>
        )
      ) : (
        <section className={`panel ${styles.registry}`}>
          <div className={styles.toolbar}>
            <label className={styles.search}>
              <Search size={17} />
              <input
                aria-label={phrases.search[language]}
                type="search"
                placeholder={phrases.search[language]}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <select
              aria-label={phrases.status[language]}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(0);
              }}
            >
              <option value="">{phrases.allStatuses[language]}</option>
              {statusOptions.map((value) => (
                <option value={value} key={value}>
                  {statusText(value, language)}
                </option>
              ))}
            </select>
            <select
              aria-label={phrases.recent[language]}
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as Sort);
                setPage(0);
              }}
            >
              <option value="recent">{phrases.recent[language]}</option>
              <option value="alpha">{phrases.alphabetical[language]}</option>
              <option value="new">{phrases.newSort[language]}</option>
            </select>
            <div className={styles.toolbarRight}>
              <div className={styles.toggle}>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={phrases.table[language]}
                  aria-pressed={view === "table"}
                  onClick={() => setView("table")}
                >
                  <List size={17} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={phrases.cards[language]}
                  aria-pressed={view === "cards"}
                  onClick={() => setView("cards")}
                >
                  <LayoutGrid size={17} />
                </button>
              </div>
              <button
                type="button"
                className="button button-secondary"
                disabled={!filtered.length}
                onClick={() => exportRecords(kind, filtered, data, language)}
              >
                <ArrowDownToLine size={16} />
                {phrases.export[language]}
              </button>
            </div>
          </div>
          {!displayed.length ? (
            <div className={styles.empty}>
              <Icon size={28} />
              <p>{phrases[entries.length ? "noResults" : "empty"][language]}</p>
            </div>
          ) : view === "table" ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">
                      {
                        phrases[
                          kind === "orders" || kind === "samples"
                            ? "code"
                            : "name"
                        ][language]
                      }
                    </th>
                    <th scope="col">{phrases.overview[language]}</th>
                    <th scope="col">{phrases.status[language]}</th>
                    <th scope="col">{phrases.changed[language]}</th>
                  </tr>
                </thead>
                <tbody>
                  {displayed.map((entry) => {
                    const [subtitle, info] = meta(entry, data, language);
                    return (
                      <tr key={entry.id}>
                        <td>
                          <Link href={`${route}/${entry.id}`}>
                            {recordName(entry)} <ArrowRight size={14} />
                          </Link>
                          {"code" in entry && "name" in entry && (
                            <small>{entry.code}</small>
                          )}
                        </td>
                        <td>
                          {subtitle || "—"}
                          {info && <small>{info}</small>}
                        </td>
                        <td>
                          <Badge record={entry} language={language} />
                        </td>
                        <td className={styles.muted}>
                          {date(entry.updatedAt, language)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={styles.cardGrid}>
              {displayed.map((entry) => (
                <Link
                  href={`${route}/${entry.id}`}
                  className={styles.recordCard}
                  key={entry.id}
                >
                  <div>
                    <Icon size={18} />
                    <Badge record={entry} language={language} />
                  </div>
                  <strong>{recordName(entry)}</strong>
                  <small>
                    {meta(entry, data, language).filter(Boolean).join(" · ")}
                  </small>
                  <ArrowRight size={16} />
                </Link>
              ))}
            </div>
          )}
          <footer className={styles.listFooter}>
            <span>
              {phrases.records[language]} {filtered.length}
            </span>
            <div>
              <button
                type="button"
                className="icon-button"
                aria-label={phrases.previous[language]}
                onClick={() => setPage(current - 1)}
                disabled={current === 0}
              >
                <ChevronLeft size={17} />
              </button>
              <span>
                {current + 1} / {pages}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={phrases.next[language]}
                onClick={() => setPage(current + 1)}
                disabled={current >= pages - 1}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </footer>
        </section>
      )}
      {!loading &&
        !error &&
        permissions.read &&
        ((form === "new" && permissions.create) ||
          (form === "edit" && editable && record)) && (
          <RecordForm
            key={record?.id ?? kind}
            kind={kind}
            record={form === "edit" ? record : undefined}
            prefill={
              form === "new" && kind === "samples" ? samplePrefill : undefined
            }
            data={data}
            language={language}
            role={scope.role}
            onClose={close}
            onSave={save}
          />
        )}
    </article>
  );
}
