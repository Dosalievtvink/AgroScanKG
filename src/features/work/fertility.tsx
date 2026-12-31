"use client";

import Link from "next/link";
import { Download } from "lucide-react";
import { useState } from "react";
import {
  fertilityGroups,
  fertilitySeasonLabel,
  missingSampleFraction,
  type FertilityBin,
  type FertilityComparison,
  type FertilityFilters,
  type FertilityProjection,
  type FertilitySeries,
  type FertilitySummary,
} from "@/domain/fertility-analytics";
import { sampleTypes } from "@/domain";
import { statusText } from "@/features/records/labels";
import { choose, type Language } from "@/locales/messages";
import { useSettings } from "@/providers/settings";
import { FertilityHistory, FertilityMeans } from "./fertility-history";
import styles from "./fertility.module.css";

type Option = FertilitySeries & { key: string };
const locales = { ru: "ru-KG", ky: "ky-KG", en: "en" };

function fertilityCopy(language: Language) {
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  return {
    title: t(
      "Аналитика плодородия",
      "Түшүмдүүлүк талдоосу",
      "Fertility analytics",
    ),
    filters: t(
      "Параметры сравнения",
      "Салыштыруу параметрлери",
      "Comparison options",
    ),
    group: t("Сравнить по", "Салыштыруу", "Compare by"),
    groupNames: {
      field: t("Полям", "Талаалар", "Fields"),
      farm: t("Хозяйствам", "Чарбалар", "Farms"),
      year: t("Годам отбора", "Үлгү алынган жылдар", "Collection years"),
      season: t(
        "Сезонам отбора",
        "Үлгү алынган мезгилдер",
        "Collection seasons",
      ),
    },
    series: t(
      "Показатель, единица и методика",
      "Көрсөткүч, бирдик жана методика",
      "Analyte, unit and method",
    ),
    selectSeries: t(
      "Выберите набор измерений",
      "Өлчөөлөр топтомун тандаңыз",
      "Choose a measurement series",
    ),
    compareWith: t(
      "Второй набор измерений",
      "Экинчи өлчөө топтому",
      "Second measurement series",
    ),
    singleSeries: t("Один набор", "Бир топтом", "Single series"),
    seriesComparison: t(
      "Сравнение наборов измерений",
      "Өлчөө топтомдорун салыштыруу",
      "Measurement series comparison",
    ),
    allFarms: t("Все хозяйства", "Бардык чарбалар", "All farms"),
    allFields: t("Все поля", "Бардык талаалар", "All fields"),
    farm: t("Хозяйство", "Чарба", "Farm"),
    field: t("Поле", "Талаа", "Field"),
    dates: [
      t("Отбор с", "Үлгү алуу башталды", "Collected from"),
      t("Отбор по", "Үлгү алуу аяктады", "Collected through"),
    ],
    apply: t("Сравнить", "Салыштыруу", "Compare"),
    empty: t(
      "Для этого материала пока нет утверждённых измерений.",
      "Бул материал боюнча бекитилген өлчөөлөр азырынча жок.",
      "No approved measurements are available for this material yet.",
    ),
    stale: t(
      "Этот набор измерений больше недоступен. Выберите действующий набор.",
      "Бул өлчөөлөр топтому жеткиликтүү эмес. Жеткиликтүү топтомду тандаңыз.",
      "This series is no longer available. Choose an available series.",
    ),
    periodEmpty: t(
      "В выбранном периоде и хозяйстве нет утверждённых проб.",
      "Тандалган мезгилде жана чарбада бекитилген үлгүлөр жок.",
      "No approved samples match the selected period and location.",
    ),
    noNumeric: t(
      "У выбранных проб нет числовых результатов этой методики.",
      "Тандалган үлгүлөрдө бул методика боюнча сандык жыйынтык жок.",
      "The selected samples have no numeric results from this method.",
    ),
    methodology: t(
      "Для каждой пробы сначала рассчитано среднее её повторов. В сводку входят только точные числовые значения. Результаты с «<» и «>» подсчитаны отдельно.",
      "Адегенде ар бир үлгүнүн кайталанган өлчөөлөрүнүн орточосу эсептелет. Жыйынтыкка так сандык маанилер гана кирет. «<» жана «>» жыйынтыктары өзүнчө эсептелет.",
      "Repeats are averaged within each sample first. The summary includes exact numeric values. Results marked < or > are counted separately.",
    ),
    sampled: t(
      "Проб с результатом",
      "Жыйынтыгы бар үлгүлөр",
      "Samples with a result",
    ),
    missing: t(
      "Проб без числа",
      "Сандык жыйынтыгы жок",
      "Samples without a number",
    ),
    measured: t("Числовых измерений", "Сандык өлчөөлөр", "Numeric readings"),
    qualified: t(
      "Измерения с < или >",
      "< же > белгиси бар",
      "Readings marked < or >",
    ),
    min: t("Минимум", "Минимум", "Minimum"),
    max: t("Максимум", "Максимум", "Maximum"),
    avg: t("Среднее", "Орточо", "Average"),
    median: t("Медиана", "Медиана", "Median"),
    range: t(
      "Диапазоны и медианы",
      "Диапазондор жана медианалар",
      "Ranges and medians",
    ),
    rangeHint: t(
      "Линия показывает минимум и максимум, точка показывает медиану.",
      "Сызык минимум менен максимумду, чекит медиананы көрсөтөт.",
      "The line shows the minimum and maximum. The dot shows the median.",
    ),
    distribution: t(
      "Распределение проб",
      "Үлгүлөрдүн бөлүштүрүлүшү",
      "Sample distribution",
    ),
    distributionHint: t(
      "По средним значениям проб во всех выбранных группах.",
      "Тандалган топтордогу үлгүлөрдүн орточо маанилери боюнча.",
      "Based on sample averages across all selected groups.",
    ),
    groups: t("Таблица сравнения", "Салыштыруу таблицасы", "Comparison table"),
    label: t("Группа", "Топ", "Group"),
    sampleUnit: t("проб", "үлгү", "samples"),
    download: t("Скачать CSV", "CSV жүктөө", "Download CSV"),
    previous: t("Назад", "Артка", "Previous"),
    next: t("Дальше", "Кийинки", "Next"),
    pager: t("Страницы сравнения", "Салыштыруу беттери", "Comparison pages"),
    expiredPage: t(
      "На этой странице групп нет.",
      "Бул бетте топтор жок.",
      "No groups on this page.",
    ),
  };
}

type Copy = ReturnType<typeof fertilityCopy>;
type Format = (value: number | null) => string;

function reportUrl(
  base: string,
  filters: FertilityFilters,
  series: string,
  page: number,
) {
  return `${base}?${new URLSearchParams({ ...filters, series, page: String(page) })}`;
}

function Summary({
  summary,
  t,
  format,
  percent,
}: {
  summary: FertilitySummary;
  t: Copy;
  format: Format;
  percent: Format;
}) {
  const cards = [
    [t.sampled, `${format(summary.sampled)} / ${format(summary.samples)}`],
    [t.missing, percent(missingSampleFraction(summary))],
    [t.measured, format(summary.measured)],
    [t.qualified, format(summary.qualified)],
    [t.min, format(summary.minimum)],
    [t.max, format(summary.maximum)],
    [t.avg, format(summary.average)],
    [t.median, format(summary.median)],
  ];
  return (
    <dl className={styles.summary}>
      {cards.map(([label, value]) => (
        <div key={label} className={`panel ${styles.metric}`}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RangeChart({
  rows,
  summary,
  unit,
  t,
  format,
}: {
  rows: FertilityComparison[];
  summary: FertilitySummary;
  unit: string;
  t: Copy;
  format: Format;
}) {
  const { minimum, maximum } = summary;
  if (minimum === null || maximum === null) return null;
  const visible = rows.filter((row) => row.minimum !== null);
  if (visible.length === 0) return null;
  const scale = Math.max(Math.abs(minimum), Math.abs(maximum), 1);
  const span = maximum / scale - minimum / scale;
  const position = (value: number | null) =>
    value === null || span === 0
      ? 50
      : ((value / scale - minimum / scale) / span) * 100;
  return (
    <figure className={`panel ${styles.chart}`}>
      <figcaption>
        <h2>
          {t.range} · {unit}
        </h2>
        <p>{t.rangeHint}</p>
      </figcaption>
      <div className={styles.rangeAxis} aria-hidden="true">
        <span>{format(minimum)}</span>
        <span>{format(maximum)}</span>
      </div>
      <ul className={styles.ranges}>
        {visible.map((row) => (
          <li key={row.group_id}>
            <strong>{row.label}</strong>
            <div className={styles.track} aria-hidden="true">
              <i
                style={{
                  left: `${position(row.minimum)}%`,
                  right: `${100 - position(row.maximum)}%`,
                }}
              />
              <b style={{ left: `${position(row.median)}%` }} />
            </div>
            <small>
              {format(row.minimum)}–{format(row.maximum)} ·{" "}
              {t.median.toLowerCase()} {format(row.median)}
            </small>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Distribution({
  bins,
  unit,
  t,
  format,
}: {
  bins: FertilityBin[];
  unit: string;
  t: Copy;
  format: Format;
}) {
  if (!bins.length) return null;
  const height = Math.max(1, ...bins.map(({ samples }) => samples));
  return (
    <figure className={`panel ${styles.chart}`}>
      <figcaption>
        <h2>
          {t.distribution} · {unit}
        </h2>
        <p>{t.distributionHint}</p>
      </figcaption>
      <ul
        className={styles.histogram}
        style={{
          gridTemplateColumns: `repeat(${bins.length}, minmax(0, 1fr))`,
        }}
      >
        {bins.map(({ lower, upper, samples }, index) => (
          <li key={index}>
            <span>{format(samples)}</span>
            <i
              aria-hidden="true"
              style={{ height: `${(samples / height) * 100}%` }}
            />
            <small>
              {lower === upper ? (
                format(lower)
              ) : (
                <>
                  {format(lower)}–<wbr />
                  {format(upper)}
                </>
              )}
            </small>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function WorkFertility({
  base,
  filters,
  series,
  selected,
  report,
  comparison,
  pageSize,
  farms,
  fields,
}: {
  base: string;
  filters: FertilityFilters;
  series: Option[];
  selected?: Option;
  report?: FertilityProjection;
  comparison?: { series: Option; report: FertilityProjection };
  pageSize: number;
  farms: { id: string; name: string }[];
  fields: { id: string; name: string; code: string; farmId: string }[];
}) {
  const language = useSettings((state) => state.language);
  const t = fertilityCopy(language);
  const [farm, setFarm] = useState(filters.farm);
  const [field, setField] = useState(filters.field);
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);
  const [primary, setPrimary] = useState(selected?.key ?? "");
  const [secondary, setSecondary] = useState(comparison?.series.key ?? "");
  const precision = new Intl.NumberFormat(locales[language], {
    maximumSignificantDigits: 8,
  });
  const ratios = new Intl.NumberFormat(locales[language], {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const format: Format = (value) =>
    value === null ? "—" : precision.format(value);
  const percent: Format = (value) =>
    value === null ? "—" : ratios.format(value);
  const pages = report ? Math.ceil(report.groups / pageSize) : 0;
  const key = selected?.key ?? "";
  const comparisons =
    report?.comparisons.map((row) => ({
      ...row,
      label:
        filters.group === "season"
          ? fertilitySeasonLabel(row.label, language)
          : row.label,
    })) ?? [];
  return (
    <>
      <h1>{t.title}</h1>
      <nav className={styles.materials} aria-label={t.filters}>
        {sampleTypes.map((material) => (
          <Link
            key={material}
            href={reportUrl(
              base,
              { ...filters, material, compareWith: "" },
              "",
              1,
            )}
            className="button button-secondary"
            aria-current={material === filters.material ? "page" : undefined}
          >
            {statusText(material, language)}
          </Link>
        ))}
      </nav>
      <form
        action={base}
        method="get"
        aria-label={t.filters}
        className={`panel ${styles.filters}`}
      >
        <input type="hidden" name="material" value={filters.material} />
        <div className={styles.series}>
          <label>
            {t.series}
            <select
              name="series"
              value={primary}
              onChange={(event) => {
                const value = event.target.value;
                if (secondary === value) setSecondary("");
                setPrimary(value);
              }}
              required
            >
              <option value="">{t.selectSeries}</option>
              {series.map((item) => (
                <option value={item.key} key={item.key}>
                  {[item.analyte, item.unit, item.method, item.reference]
                    .filter(Boolean)
                    .join(" · ")}
                </option>
              ))}
            </select>
          </label>
          {series.length > 1 && (
            <label>
              {t.compareWith}
              <select
                name="compareWith"
                value={secondary}
                onChange={(event) => setSecondary(event.target.value)}
              >
                <option value="">{t.singleSeries}</option>
                {series
                  .filter((item) => item.key !== primary)
                  .map((item) => (
                    <option value={item.key} key={item.key}>
                      {[item.analyte, item.unit, item.method, item.reference]
                        .filter(Boolean)
                        .join(" · ")}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
        <label>
          {t.group}
          <select name="group" defaultValue={filters.group}>
            {fertilityGroups.map((group) => (
              <option value={group} key={group}>
                {t.groupNames[group]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.farm}
          <select
            name="farm"
            value={farm}
            onChange={(event) => {
              const value = event.target.value;
              if (
                value &&
                !fields.some(
                  (item) => item.id === field && item.farmId === value,
                )
              )
                setField("");
              setFarm(value);
            }}
          >
            <option value="">{t.allFarms}</option>
            {farms.map(({ id, name }) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.field}
          <select
            name="field"
            value={field}
            onChange={(event) => setField(event.target.value)}
          >
            <option value="">{t.allFields}</option>
            {fields
              .filter((item) => !farm || item.farmId === farm)
              .map(({ id, code, name }) => (
                <option value={id} key={id}>
                  {name} · {code}
                </option>
              ))}
          </select>
        </label>
        <label>
          {t.dates[0]}
          <input
            type="date"
            name="from"
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label>
          {t.dates[1]}
          <input
            type="date"
            name="to"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <button
          className="button button-primary"
          disabled={series.length === 0}
        >
          {t.apply}
        </button>
      </form>
      {!report || !selected ? (
        <p role="status" className={styles.notice}>
          {series.length ? t.stale : t.empty}
        </p>
      ) : report.summary.samples === 0 ? (
        <p role="status" className={styles.notice}>
          {t.periodEmpty}
        </p>
      ) : (
        <>
          <div className={styles.context}>
            <div>
              <h2>
                {selected.analyte} · {selected.unit}
              </h2>
              <p>
                {[selected.method, selected.reference]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <a
              className="button button-secondary"
              href={reportUrl(
                `${base}/export`,
                { ...filters, compareWith: comparison?.series.key ?? "" },
                key,
                1,
              )}
            >
              <Download size={16} />
              {t.download}
            </a>
          </div>
          <p>{t.methodology}</p>
          {comparison && (
            <section
              className={`panel ${styles.chart}`}
              aria-label={t.seriesComparison}
            >
              <h2>{t.seriesComparison}</h2>
              <div className={styles.seriesComparison}>
                {[{ series: selected, report }, comparison].map(
                  ({ series, report }) => (
                    <div className={styles.seriesCard} key={series.key}>
                      <h3>
                        {series.analyte} · {series.unit}
                      </h3>
                      <p>
                        {[series.method, series.reference]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <dl>
                        <div>
                          <dt>{t.avg}</dt>
                          <dd>{format(report.summary.average)}</dd>
                        </div>
                        <div>
                          <dt>{t.median}</dt>
                          <dd>{format(report.summary.median)}</dd>
                        </div>
                        <div>
                          <dt>{t.sampled}</dt>
                          <dd>
                            {format(report.summary.sampled)} /{" "}
                            {format(report.summary.samples)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ),
                )}
              </div>
            </section>
          )}
          <Summary
            summary={report.summary}
            t={t}
            format={format}
            percent={percent}
          />
          {report.summary.sampled === 0 ? (
            <p role="status">{t.noNumeric}</p>
          ) : (
            <div className={styles.charts}>
              <RangeChart
                rows={comparisons}
                summary={report.summary}
                unit={selected.unit}
                t={t}
                format={format}
              />
              <Distribution
                bins={report.histogram}
                unit={selected.unit}
                t={t}
                format={format}
              />
              <FertilityMeans
                rows={comparisons}
                unit={selected.unit}
                language={language}
                format={format}
              />
            </div>
          )}
          <section className={`panel ${styles.chart}`} aria-label={t.groups}>
            <h2>
              {t.groups} · {selected.unit}
            </h2>
            {comparisons.length > 0 ? (
              <div
                className={styles.tableScroll}
                role="region"
                aria-label={t.groups}
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      {[
                        t.label,
                        t.sampled,
                        t.missing,
                        t.measured,
                        t.qualified,
                        t.min,
                        t.max,
                        t.avg,
                        t.median,
                      ].map((label) => (
                        <th key={label} scope="col">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparisons.map((row) => (
                      <tr key={row.group_id}>
                        <th scope="row">{row.label}</th>
                        <td>
                          {format(row.sampled)} / {format(row.samples)}
                        </td>
                        <td>{percent(missingSampleFraction(row))}</td>
                        <td>{format(row.measured)}</td>
                        <td>{format(row.qualified)}</td>
                        <td>{format(row.minimum)}</td>
                        <td>{format(row.maximum)}</td>
                        <td>{format(row.average)}</td>
                        <td>{format(row.median)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>{t.expiredPage}</p>
            )}
            {(filters.page > 1 || pages > 1) && (
              <nav className={styles.paging} aria-label={t.pager}>
                {filters.page > 1 && (
                  <Link
                    href={reportUrl(
                      base,
                      filters,
                      key,
                      Math.min(pages, filters.page - 1),
                    )}
                  >
                    {t.previous}
                  </Link>
                )}
                <span>
                  {filters.page} / {pages}
                </span>
                {filters.page < pages && (
                  <Link href={reportUrl(base, filters, key, filters.page + 1)}>
                    {t.next}
                  </Link>
                )}
              </nav>
            )}
          </section>
          <FertilityHistory
            report={report}
            unit={selected.unit}
            language={language}
            format={format}
          />
        </>
      )}
    </>
  );
}
