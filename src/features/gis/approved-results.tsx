"use client";

import { ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { useState } from "react";
import { statusText } from "@/features/records/labels";
import { choose, type Language } from "@/locales/messages";
import {
  displayedQualifier,
  measurementFilterKeys,
  type ApprovedDisplayPoint,
  type MeasurementFilters,
} from "./approved-points";
import type { MapItem } from "./geometry";
import styles from "./workspace.module.css";

const locale = { ru: "ru-KG", ky: "ky-KG", en: "en-GB" };
const pageSize = 10;

export function formatBishkekDate(value: string, language: Language) {
  return new Intl.DateTimeFormat(locale[language], {
    dateStyle: "medium",
    timeZone: "Asia/Bishkek",
  }).format(new Date(value));
}

export const gisLocale = (language: Language) => locale[language];

function qualifierSymbol(qualifier: string) {
  if (qualifier === "less-than") return "<";
  if (qualifier === "greater-than") return ">";
  return "=";
}

function qualifierLabel(qualifier: string, language: Language) {
  const comparison =
    qualifier === "less-than"
      ? choose(language, "Меньше", "Кичине", "Less than")
      : qualifier === "greater-than"
        ? choose(language, "Больше", "Чоң", "Greater than")
        : choose(language, "Равно", "Барабар", "Equal");
  return `${comparison} (${qualifierSymbol(qualifier)})`;
}

export function ApprovedResultFilters({
  language,
  options,
  filters,
  change,
}: {
  language: Language;
  options: Record<keyof MeasurementFilters, string[]>;
  filters: MeasurementFilters;
  change: (key: keyof MeasurementFilters, value: string) => void;
}) {
  const labels = {
    analyte: choose(language, "Показатель", "Көрсөткүч", "Analyte"),
    unit: choose(language, "Единица", "Өлчөө бирдиги", "Unit"),
    method: choose(language, "Методика", "Методика", "Method"),
    qualifier: choose(
      language,
      "Квалификатор",
      "Салыштыруу белгиси",
      "Qualifier",
    ),
  };
  return (
    <fieldset className={styles.resultFilters}>
      <legend className="sr-only">
        {choose(
          language,
          "Фильтры измерений",
          "Өлчөөлөрдүн чыпкалары",
          "Measurement filters",
        )}
      </legend>
      {measurementFilterKeys.map((key) => (
        <label key={key}>
          <span>{labels[key]}</span>
          <select
            value={filters[key]}
            onChange={(event) => change(key, event.target.value)}
          >
            <option value="">{choose(language, "Все", "Баары", "All")}</option>
            {filters[key] && !options[key].includes(filters[key]) && (
              <option value={filters[key]}>
                {key === "qualifier"
                  ? qualifierLabel(filters[key], language)
                  : filters[key]}
              </option>
            )}
            {options[key].map((option) => (
              <option key={option} value={option}>
                {key === "qualifier"
                  ? qualifierLabel(option, language)
                  : option}
              </option>
            ))}
          </select>
        </label>
      ))}
    </fieldset>
  );
}

export function ApprovedResultTable({
  language,
  points,
  loading,
  error,
  retry,
  selection,
  select,
}: {
  language: Language;
  points: readonly ApprovedDisplayPoint[];
  loading: boolean;
  error: boolean;
  retry: () => void;
  selection: MapItem | null;
  select: (item: MapItem) => void;
}) {
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const [page, setPage] = useState(0);
  const rows = points.flatMap(({ sample, review, measurements }) =>
    measurements.map((measurement) => ({ sample, review, measurement })),
  );
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pageCount - 1);
  const visible = rows.slice(current * pageSize, (current + 1) * pageSize);
  const format = new Intl.NumberFormat(locale[language], {
    maximumSignificantDigits: 16,
  });

  return (
    <section
      className={"panel " + styles.results}
      aria-labelledby="gis-approved-results"
    >
      <header>
        <h2 id="gis-approved-results">
          {local(
            "Измерения по точкам",
            "Чекиттердеги өлчөөлөр",
            "Measurements by point",
          )}
        </h2>
        {rows.length > 0 && (
          <p aria-live="polite">
            {local("Измерений", "Өлчөөлөр", "Measurements")}:{" "}
            {format.format(rows.length)}
          </p>
        )}
      </header>
      {error ? (
        <div role="alert" className={styles.resultStatus}>
          <p>
            {local(
              "Не удалось загрузить утверждённые измерения.",
              "Бекитилген өлчөөлөр жүктөлгөн жок.",
              "Could not load approved measurements.",
            )}
          </p>
          <button className="button button-secondary" onClick={retry}>
            {local("Повторить", "Кайталоо", "Retry")}
          </button>
        </div>
      ) : loading ? (
        <p role="status" className={styles.resultStatus}>
          {local(
            "Загружаем утверждённые измерения…",
            "Бекитилген өлчөөлөр жүктөлүүдө…",
            "Loading approved measurements…",
          )}
        </p>
      ) : rows.length === 0 ? (
        <p role="status" className={styles.resultStatus}>
          {local(
            "Нет утверждённых измерений с координатами для выбранных фильтров.",
            "Тандалган чыпкаларга ылайык координаттары бар бекитилген өлчөөлөр жок.",
            "No approved measurements with coordinates match the selected filters.",
          )}
        </p>
      ) : (
        <>
          <div
            className={styles.resultTableScroll}
            role="region"
            aria-label={local(
              "Таблица измерений",
              "Өлчөөлөрдүн таблицасы",
              "Measurements table",
            )}
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{local("Проба", "Үлгү", "Sample")}</th>
                  <th scope="col">
                    {local("Материал", "Материал", "Material")}
                  </th>
                  <th scope="col">
                    {local("Показатель", "Көрсөткүч", "Analyte")}
                  </th>
                  <th scope="col">
                    {local("Результат", "Жыйынтык", "Result")}
                  </th>
                  <th scope="col">{local("Методика", "Методика", "Method")}</th>
                  <th scope="col">
                    {local("Измерено", "Өлчөндү", "Measured")}
                  </th>
                  <th scope="col">
                    {local("Утверждено", "Бекитилди", "Approved")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map(({ sample, review, measurement }) => (
                  <tr key={sample.id + ":" + measurement.id}>
                    <th scope="row">
                      <button
                        type="button"
                        className={styles.resultPoint}
                        aria-pressed={
                          selection?.kind === "approved-sample" &&
                          selection.id === sample.id
                        }
                        onClick={() =>
                          select({ kind: "approved-sample", id: sample.id })
                        }
                      >
                        <MapPin size={14} aria-hidden /> {sample.code}
                      </button>
                    </th>
                    <td>{statusText(sample.type, language)}</td>
                    <td>{measurement.analyte}</td>
                    <td className={styles.resultValue}>
                      {qualifierSymbol(displayedQualifier(measurement))}{" "}
                      {format.format(measurement.value)} {measurement.unit}
                    </td>
                    <td>{measurement.method}</td>
                    <td>
                      {formatBishkekDate(measurement.measuredAt, language)}
                    </td>
                    <td>{formatBishkekDate(review.createdAt, language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pageCount > 1 && (
            <footer className={styles.resultPager}>
              <button
                className="icon-button"
                type="button"
                aria-label={local(
                  "Предыдущая страница",
                  "Мурунку бет",
                  "Previous page",
                )}
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft size={17} aria-hidden />
              </button>
              <span>
                {current + 1} / {pageCount}
              </span>
              <button
                className="icon-button"
                type="button"
                aria-label={local(
                  "Следующая страница",
                  "Кийинки бет",
                  "Next page",
                )}
                disabled={current + 1 === pageCount}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight size={17} aria-hidden />
              </button>
            </footer>
          )}
        </>
      )}
    </section>
  );
}
