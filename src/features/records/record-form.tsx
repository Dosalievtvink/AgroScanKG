"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { LocateFixed, Plus, Trash2, X } from "lucide-react";
import {
  calculateOrderTotal,
  can,
  type EntityKind,
  type OrderItem,
  type Role,
  type WorkspaceData,
} from "@/domain";
import { locale, phrases, registry, type Language } from "./labels";
import {
  buildChange,
  changedValues,
  controls,
  initialValues,
  optionsFor,
  recordKey,
  type RecordChange,
  type RecordEntity,
  type Values,
} from "./record-schema";
import styles from "./records.module.css";

type Props = {
  kind: EntityKind;
  record?: RecordEntity;
  prefill?: Values;
  data: WorkspaceData;
  language: Language;
  role: Role;
  onClose: () => void;
  onSave: (change: RecordChange) => Promise<void>;
};

type EditItem = {
  id: string;
  name: string;
  quantity: string;
  unitPrice: string;
};

function itemState(items: OrderItem[]): EditItem[] {
  return items.map((item) => ({
    id: recordKey(),
    name: item.name,
    quantity: String(item.quantity),
    unitPrice: String(item.unitPrice),
  }));
}

export const fieldSampleStatuses = [
  "draft",
  "registered",
  "collected",
  "in-transit",
];

export function RecordForm({
  kind,
  record,
  prefill,
  data,
  language,
  role,
  onClose,
  onSave,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [values, setValues] = useState(() => ({
    ...initialValues(kind, record),
    ...prefill,
  }));
  const [items, setItems] = useState(() =>
    kind === "orders"
      ? itemState(
          record && "items" in record
            ? record.items
            : [{ name: "", quantity: 1, unitPrice: 0 }],
        )
      : [],
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState(false);
  const title = record
    ? phrases.edit[language]
    : registry[kind].create[language];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function cancel() {
    if (busy || (dirty && !window.confirm(phrases.discard[language]))) return;
    onClose();
  }

  function edit(key: Parameters<typeof changedValues>[1], value: string) {
    setValues((previous) => changedValues(previous, key, value, kind, data));
    setDirty(true);
  }

  function editItem(
    id: string,
    key: "name" | "quantity" | "unitPrice",
    value: string,
  ) {
    setItems((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, [key]: value } : item,
      ),
    );
    setDirty(true);
  }

  function locate() {
    setGpsError(false);
    if (!navigator.geolocation) {
      setGpsError(true);
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setValues((previous) => ({
          ...previous,
          latitude: coords.latitude.toFixed(7),
          longitude: coords.longitude.toFixed(7),
          gpsAccuracyM: coords.accuracy.toFixed(1),
        }));
        setDirty(true);
        setGpsBusy(false);
      },
      () => {
        setGpsBusy(false);
        setGpsError(true);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const orderItems = items.map(({ name, quantity, unitPrice }) => ({
        name: name.trim(),
        quantity: Number(quantity),
        unitPrice: Number(unitPrice),
      }));
      await onSave(buildChange(kind, values, orderItems, record));
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : phrases.updateError[language],
      );
      setBusy(false);
    }
  }

  const orderItems = items.map((item) => ({
    name: item.name,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unitPrice),
  }));
  const total = new Intl.NumberFormat(locale(language), {
    style: "currency",
    currency: "KGS",
  }).format(calculateOrderTotal(orderItems, Number(values.discount ?? 0)));

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <form onSubmit={submit} className={styles.dialogForm}>
        <header className={styles.dialogHeader}>
          <div>
            <span className={styles.eyebrow}>
              {registry[kind].title[language]}
            </span>
            <h2 id={headingId}>{title}</h2>
          </div>
          <button
            type="button"
            onClick={cancel}
            className="icon-button"
            aria-label={phrases.close[language]}
            disabled={busy}
          >
            <X size={19} />
          </button>
        </header>
        <div className={styles.dialogBody}>
          <fieldset disabled={busy} className={styles.formGrid}>
            {controls(kind, record).map((control) => {
              if (control.key === "orderId" && !can(role, "orders", "read"))
                return null;
              const value = values[control.key] ?? "";
              const options = optionsFor(
                control,
                data,
                values,
                language,
              ).filter(
                (entry) =>
                  role !== "field-specialist" ||
                  kind !== "samples" ||
                  control.key !== "status" ||
                  fieldSampleStatuses.includes(entry.value),
              );
              const title = phrases[control.key][language];
              if (control.type === "multiple") {
                return (
                  <fieldset
                    key={control.key}
                    className={`${styles.full} ${styles.checkFieldset}`}
                  >
                    <legend>{title}</legend>
                    <div className={styles.checkboxList}>
                      {options.length === 0 && (
                        <span>{phrases.relatedEmpty[language]}</span>
                      )}
                      {options.map((entry) => (
                        <label key={entry.value}>
                          <input
                            type="checkbox"
                            checked={value.split("|").includes(entry.value)}
                            onChange={(event) => {
                              const current = value.split("|").filter(Boolean);
                              edit(
                                control.key,
                                (event.target.checked
                                  ? [...current, entry.value]
                                  : current.filter((id) => id !== entry.value)
                                ).join("|"),
                              );
                            }}
                          />
                          {entry.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                );
              }
              return (
                <label
                  key={control.key}
                  className={
                    control.type === "textarea" ? styles.full : undefined
                  }
                >
                  <span>
                    {title}
                    {control.required && (
                      <span className={styles.required} aria-hidden="true">
                        {" "}
                        *
                      </span>
                    )}
                  </span>
                  {control.type === "textarea" ? (
                    <textarea
                      rows={3}
                      name={control.key}
                      value={value}
                      maxLength={2000}
                      onChange={(event) =>
                        edit(control.key, event.target.value)
                      }
                    />
                  ) : control.options || control.relation ? (
                    <select
                      name={control.key}
                      value={value}
                      required={control.required}
                      onChange={(event) =>
                        edit(control.key, event.target.value)
                      }
                    >
                      <option value="">{phrases.choose[language]}</option>
                      {options.map((entry) => (
                        <option key={entry.value} value={entry.value}>
                          {entry.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      name={control.key}
                      value={value}
                      type={control.type ?? "text"}
                      required={control.required}
                      min={control.min}
                      max={control.max}
                      step={control.step}
                      maxLength={240}
                      onChange={(event) =>
                        edit(control.key, event.target.value)
                      }
                    />
                  )}
                </label>
              );
            })}
          </fieldset>
          {kind === "samples" && (
            <div className={styles.inlineTools}>
              <button
                type="button"
                className="button button-secondary"
                onClick={locate}
                disabled={gpsBusy || busy}
              >
                <LocateFixed size={16} />{" "}
                {phrases[gpsBusy ? "locating" : "coordinates"][language]}
              </button>
              {gpsError && (
                <span role="status" className={styles.error}>
                  {phrases.geoError[language]}
                </span>
              )}
            </div>
          )}
          {kind === "orders" && (
            <section
              className={styles.services}
              aria-label={phrases.orderItems[language]}
            >
              <h3>{phrases.orderItems[language]}</h3>
              {items.map((item) => (
                <div className={styles.serviceRow} key={item.id}>
                  <label>
                    <span>{phrases.service[language]}</span>
                    <input
                      value={item.name}
                      required
                      maxLength={240}
                      disabled={busy}
                      onChange={(event) =>
                        editItem(item.id, "name", event.target.value)
                      }
                    />
                  </label>
                  <label>
                    <span>{phrases.quantity[language]}</span>
                    <input
                      value={item.quantity}
                      type="number"
                      min="1"
                      step="1"
                      required
                      disabled={busy}
                      onChange={(event) =>
                        editItem(item.id, "quantity", event.target.value)
                      }
                    />
                  </label>
                  <label>
                    <span>{phrases.unitPrice[language]}</span>
                    <input
                      value={item.unitPrice}
                      type="number"
                      min="0"
                      step=".01"
                      required
                      disabled={busy}
                      onChange={(event) =>
                        editItem(item.id, "unitPrice", event.target.value)
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={phrases.removeService[language]}
                    disabled={busy || items.length <= 1}
                    onClick={() => {
                      setItems((previous) =>
                        previous.filter((entry) => entry.id !== item.id),
                      );
                      setDirty(true);
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <div className={styles.serviceFooter}>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  onClick={() => {
                    setItems((previous) => [
                      ...previous,
                      ...itemState([{ name: "", quantity: 1, unitPrice: 0 }]),
                    ]);
                    setDirty(true);
                  }}
                >
                  <Plus size={16} /> {phrases.addService[language]}
                </button>
                <strong>
                  {phrases.orderTotal[language]} {total}
                </strong>
              </div>
            </section>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </div>
        <footer className={styles.dialogFooter}>
          <small>{phrases.recordFooter[language]}</small>
          <button
            type="button"
            className="button button-secondary"
            onClick={cancel}
            disabled={busy}
          >
            {phrases.cancel[language]}
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={busy || gpsBusy}
          >
            {phrases[busy ? "processing" : "save"][language]}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
