import {
  fertilitySeasonLabel,
  fertilitySeasonNames,
  type FertilityComparison,
  type FertilityProjection,
  type FertilitySeason,
} from "@/domain/fertility-analytics";
import { choose, type Language } from "@/locales/messages";
import styles from "./fertility.module.css";

type ChartProps = {
  unit: string;
  language: Language;
  format: (value: number | null) => string;
};

export function FertilityMeans({
  rows,
  unit,
  language,
  format,
}: ChartProps & {
  rows: FertilityComparison[];
}) {
  const values = rows.flatMap(({ average, label, group_id }) =>
    average === null ? [] : [{ average, label, group_id }],
  );
  if (!values.length) return null;
  const low = Math.min(0, ...values.map(({ average }) => average));
  const high = Math.max(0, ...values.map(({ average }) => average));
  const position = (value: number) =>
    high === low ? 50 : ((value - low) / (high - low)) * 100;
  const zero = position(0);
  return (
    <figure className={`panel ${styles.chart}`}>
      <figcaption>
        <h2>
          {choose(
            language,
            "Средние по группам",
            "Топтордун орточо маанилери",
            "Group averages",
          )}{" "}
          · {unit}
        </h2>
      </figcaption>
      <ul className={styles.ranges}>
        {values.map(({ group_id, label, average }) => (
          <li key={group_id}>
            <div className={styles.valueLabel}>
              <strong>{label}</strong>
              <span>{format(average)}</span>
            </div>
            <div className={styles.barTrack} aria-hidden="true">
              <i
                style={{
                  left: `${Math.min(zero, position(average))}%`,
                  width: `${Math.abs(position(average) - zero)}%`,
                }}
              />
              <b style={{ left: `${zero}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

type DataPoint = { id: string; x: number; y: number | null; label: string };

function TemporalPlot({
  title,
  note,
  data,
  format,
  connect = false,
}: {
  title: string;
  note: string;
  data: DataPoint[];
  format: ChartProps["format"];
  connect?: boolean;
}) {
  const values = data.flatMap(({ y }) => (y === null ? [] : [y]));
  if (!values.length) return null;
  const first = data[0];
  const last = data[data.length - 1];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = (value: number) =>
    `${first.x === last.x ? 50 : 3 + ((value - first.x) / (last.x - first.x)) * 94}%`;
  const y = (value: number) =>
    `${low === high ? 50 : 5 + ((high - value) / (high - low)) * 90}%`;
  return (
    <figure className={`panel ${styles.chart}`}>
      <figcaption>
        <h2>{title}</h2>
        <p>{note}</p>
      </figcaption>
      <div className={styles.temporal}>
        <div className={styles.temporalAxis}>
          <span>{format(high)}</span>
          <span>{low === high ? "" : format(low)}</span>
        </div>
        <div className={styles.temporalBody}>
          <svg
            className={styles.temporalPlot}
            role="img"
            aria-label={`${title} · ${first.label} – ${last.label} · ${format(low)}–${format(high)}`}
          >
            {data.map((point, index) => {
              if (point.y === null) return null;
              const previous = data[index - 1];
              const previousValue = previous?.y;
              const line =
                connect && previousValue != null && point.x - previous.x === 1;
              return (
                <g key={point.id}>
                  {line && (
                    <line
                      x1={x(previous.x)}
                      y1={y(previousValue)}
                      x2={x(point.x)}
                      y2={y(point.y)}
                    />
                  )}
                  <circle cx={x(point.x)} cy={y(point.y)} r={connect ? 4 : 3.5}>
                    <title>{`${point.label} · ${format(point.y)}`}</title>
                  </circle>
                </g>
              );
            })}
          </svg>
          <div className={styles.temporalDates}>
            <span>{first.label}</span>
            <span>{first.x === last.x ? "" : last.label}</span>
          </div>
        </div>
      </div>
    </figure>
  );
}

function SeasonHeatmap({
  seasons,
  unit,
  language,
  format,
}: ChartProps & { seasons: FertilitySeason[] }) {
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const values = seasons.flatMap(({ average }) =>
    average === null ? [] : [average],
  );
  const low = Math.min(...values);
  const high = Math.max(...values);
  const years = Array.from(new Set(seasons.map(({ year }) => year))).reverse();
  const cells = new Map(
    seasons.map((season) => [`${season.year}-${season.season}`, season]),
  );
  return (
    <figure className={`panel ${styles.chart} ${styles.heatmap}`}>
      <figcaption>
        <h2>
          {t(
            "Тепловая карта сезонов",
            "Мезгилдердин жылуулук картасы",
            "Seasonal heatmap",
          )}{" "}
          · {unit}
        </h2>
        <p>
          {t(
            "Среднее по пробам в сезоне",
            "Мезгилдеги үлгүлөрдүн орточосу",
            "Average across samples in each season",
          )}{" "}
          · {format(low)}–{format(high)} {unit}
        </p>
      </figcaption>
      <table
        aria-label={t(
          "Средние по сезонам",
          "Мезгилдик орточо маанилер",
          "Seasonal averages",
        )}
      >
        <thead>
          <tr>
            <th scope="col">{t("Год", "Жыл", "Year")}</th>
            {fertilitySeasonNames[language].map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {years.map((year) => (
            <tr key={year}>
              <th scope="row">{year}</th>
              {fertilitySeasonNames[language].map((name, index) => {
                const season = cells.get(`${year}-${index + 1}`);
                const value = season?.average ?? null;
                const strength =
                  value === null
                    ? 0
                    : high === low
                      ? 15
                      : 7 + ((value - low) / (high - low)) * 25;
                return (
                  <td
                    key={name}
                    style={{
                      backgroundColor: `color-mix(in srgb, var(--primary) ${strength}%, var(--surface))`,
                    }}
                  >
                    {format(value)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function FertilityHistory({
  report,
  unit,
  language,
  format,
}: ChartProps & {
  report: Pick<FertilityProjection, "summary" | "seasons" | "points">;
}) {
  if (report.points.length === 0) return null;
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const date = new Intl.DateTimeFormat(language, {
    timeZone: "Asia/Bishkek",
    dateStyle: "medium",
  });
  const scatterHint =
    report.points.length < report.summary.sampled
      ? t(
          "Показаны 200 последних проб.",
          "Акыркы 200 үлгү көрсөтүлдү.",
          "Shows the latest 200 samples.",
        )
      : t(
          "Каждая точка показывает среднее по одной пробе.",
          "Ар бир чекит бир үлгүнүн орточосун көрсөтөт.",
          "Each point is one sample average.",
        );
  const seasonPlot = report.seasons.map(({ year, season, average }) => {
    const key = `${year}-${season}`;
    return {
      id: key,
      label: fertilitySeasonLabel(key, language),
      x: year * 4 + season,
      y: average,
    };
  });
  return (
    <section
      className={styles.history}
      aria-label={t(
        "История показателя",
        "Көрсөткүчтүн тарыхы",
        "Analyte history",
      )}
    >
      <h2>
        {t("История показателя", "Көрсөткүчтүн тарыхы", "Analyte history")}
      </h2>
      <p>
        {t(
          "Сезоны определяются датой отбора в Бишкеке. Декабрь относится к зиме следующего года. На графиках до 40 последних сезонов с пробами.",
          "Мезгилдер Бишкек убактысындагы үлгү алуу күнү боюнча аныкталат. Декабрь кийинки жылдын кышына кирет. Графиктерде үлгүсү бар акыркы 40 мезгилге чейин көрсөтүлөт.",
          "Seasons use collection dates in Bishkek. December belongs to the following winter. Charts cover up to the latest 40 seasons with samples.",
        )}
      </p>
      <div className={styles.charts}>
        <TemporalPlot
          title={`${t("Динамика по сезонам", "Мезгилдер боюнча өзгөрүү", "Seasonal trend")} · ${unit}`}
          note={t(
            "Линия соединяет соседние сезоны с числовым средним.",
            "Сызык сандык орточосу бар катарлаш мезгилдерди бириктирет.",
            "The line connects consecutive seasons with a numeric average.",
          )}
          data={seasonPlot}
          format={format}
          connect
        />
        <TemporalPlot
          title={`${t("Значения отдельных проб", "Айрым үлгүлөрдүн маанилери", "Individual sample values")} · ${unit}`}
          note={scatterHint}
          data={report.points.map((point) => {
            const x = Date.parse(`${point.date}T00:00:00Z`);
            return { id: point.id, x, y: point.value, label: date.format(x) };
          })}
          format={format}
        />
      </div>
      {report.seasons.some(({ average }) => average !== null) && (
        <SeasonHeatmap
          seasons={report.seasons}
          unit={unit}
          language={language}
          format={format}
        />
      )}
    </section>
  );
}
