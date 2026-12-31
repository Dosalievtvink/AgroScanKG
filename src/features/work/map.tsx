"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Crosshair,
  Download,
  Layers3,
  MapPin,
  Ruler,
  Scan,
  Search,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { readWorkMapMeasurements } from "@/app/work/gis-actions";
import { sampleTypes } from "@/domain";
import {
  emptyMeasurementFilters,
  filterApprovedPoints,
  measurementFilterOptions,
} from "@/features/gis/approved-points";
import {
  ApprovedResultFilters,
  ApprovedResultTable,
  formatBishkekDate,
  gisLocale,
} from "@/features/gis/approved-results";
import { exportGeoJson } from "@/features/gis/geojson-download";
import type {
  FarmFeatures,
  MapItem,
  MapProperties,
} from "@/features/gis/geometry";
import type { Coordinate } from "@/features/gis/map";
import { baseMaps, type BaseMap } from "@/features/gis/map-style";
import { distanceMeters, readCoordinate } from "@/features/gis/work-geometry";
import { statusText } from "@/features/records/labels";
import { downloadReportCsv } from "@/features/reports/download";
import { useSettings } from "@/providers/settings";
import styles from "./map.module.css";

const FarmMap = dynamic(() => import("@/features/gis/map"), { ssr: false });
const labels = {
  map: "Поля и пробы",
  unavailable: "Карта недоступна. Откройте поле или пробу из списка.",
  location: "Моё местоположение",
  full: "На весь экран",
  exit: "Выйти из полноэкранного режима",
};
const kindLabel = {
  field: "Контур поля",
  sample: "Точка пробы",
  "approved-sample": "Утверждённая проба",
};
const baseLabels: Record<BaseMap, string> = {
  satellite: "Спутник",
  streets: "Улицы",
  light: "Светлая",
  dark: "Тёмная",
  local: "Только контуры и точки",
};
const date = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Bishkek",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const area = new Intl.NumberFormat("ru-KG", { maximumFractionDigits: 2 });

function objectPath(base: string, item: MapProperties) {
  return `${base}/${item.kind === "field" ? "fields" : "laboratory"}/${item.id}`;
}

export function WorkMap({
  organization,
  actorId,
  features,
  readResults,
  editFields,
}: {
  organization: string;
  actorId: string;
  features: FarmFeatures["features"];
  readResults: boolean;
  editFields: boolean;
}) {
  const language = useSettings((settings) => settings.language);
  const [fields, setFields] = useState(true);
  const [samples, setSamples] = useState(true);
  const [results, setResults] = useState(false);
  const [material, setMaterial] = useState("");
  const [sampleDate, setSampleDate] = useState("");
  const [query, setQuery] = useState("");
  const [baseMap, setBaseMap] = useState<BaseMap>("satellite");
  const [opacity, setOpacity] = useState(25);
  const [filter, setFilter] = useState(emptyMeasurementFilters);
  const [selection, select] = useState<MapItem | null>(null);
  const [zoom, setZoom] = useState(0);
  const [fit, setFit] = useState(0);
  const [focus, setFocus] = useState<Coordinate | null>(null);
  const [points, setPoints] = useState<Coordinate[] | null>(null);

  const approvedIds = useMemo(
    () =>
      features
        .filter(({ properties }) => properties.kind === "approved-sample")
        .map(({ properties }) => properties.id),
    [features],
  );
  const values = useQuery({
    queryKey: ["work-map-measurements", organization, actorId, approvedIds],
    enabled: readResults && results && approvedIds.length > 0,
    staleTime: 0,
    queryFn: async () => {
      const result = await readWorkMapMeasurements(organization, approvedIds);
      if (!result)
        throw new Error("Не удалось прочитать утверждённые измерения.");
      return result;
    },
  });
  const geographicObjects = useMemo(
    () =>
      features.filter(
        ({ properties }) =>
          properties.kind === "field" ||
          ((!material || properties.material === material) &&
            (!sampleDate ||
              (properties.observedAt &&
                date.format(new Date(properties.observedAt)) === sampleDate))),
      ),
    [features, material, sampleDate],
  );
  const measuredPoints = useMemo(() => {
    if (!results || values.isError || !values.data) return [];
    const ids = new Set(
      geographicObjects.map(({ properties }) => properties.id),
    );
    return values.data.points.filter(({ sample }) => ids.has(sample.id));
  }, [geographicObjects, results, values.data, values.isError]);
  const filteredPoints = useMemo(
    () => filterApprovedPoints(measuredPoints, filter),
    [measuredPoints, filter],
  );
  const data = useMemo<FarmFeatures>(() => {
    const matches = new Map(
      filteredPoints.map((point) => [point.sample.id, point]),
    );
    return {
      type: "FeatureCollection",
      features: geographicObjects.flatMap((feature) => {
        const { properties } = feature;
        if (properties.kind === "field") return fields ? [feature] : [];
        if (!results) return samples ? [feature] : [];
        const point = matches.get(properties.id);
        if (point)
          return [
            {
              ...feature,
              properties: {
                ...properties,
                approvedAt: point.review.createdAt,
                measurements: point.measurements.map(
                  ({
                    analyte,
                    value,
                    unit,
                    method,
                    qualifier,
                    measuredAt,
                  }) => ({
                    analyte,
                    value,
                    unit,
                    method,
                    qualifier,
                    measuredAt,
                  }),
                ),
              },
            },
          ];
        return samples
          ? [{ ...feature, properties: { ...properties, kind: "sample" } }]
          : [];
      }),
    };
  }, [geographicObjects, fields, samples, results, filteredPoints]);
  const chosen = data.features.find(
    ({ properties }) =>
      properties.id === selection?.id && properties.kind === selection.kind,
  )?.properties;
  const search = query.trim().toLocaleLowerCase("ru");
  const visible = data.features.filter(
    ({ properties }) =>
      !search ||
      [
        properties.code,
        properties.name,
        properties.farm,
        properties.field,
      ].some((value) => value?.toLocaleLowerCase("ru").includes(search)),
  );
  const location = readCoordinate(query);
  const base = `/work/${organization}`;
  const length = points ? distanceMeters(points) : 0;

  function locate(item: MapItem) {
    setFocus(null);
    select(item);
    setZoom((value) => value + 1);
  }

  return (
    <>
      <div className={styles.workspace}>
        <aside className={styles.sidebar} aria-label="Инструменты карты">
          <form
            className={styles.search}
            onSubmit={(event) => {
              event.preventDefault();
              if (location) {
                select(null);
                setFocus(location);
              } else if (visible.length > 0) locate(visible[0].properties);
            }}
          >
            <Search size={18} aria-hidden />
            <input
              type="search"
              aria-label="Найти поле, пробу или координаты"
              placeholder="Поле, проба или координаты"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button
              type="submit"
              className="icon-button"
              aria-label="Найти на карте"
              disabled={!search || (!visible.length && !location)}
            >
              <Crosshair size={18} />
            </button>
          </form>
          {location && (
            <button
              type="button"
              className={styles.coordinateResult}
              onClick={() => {
                select(null);
                setFocus(location);
              }}
            >
              <MapPin size={17} /> Перейти к {location[1]}, {location[0]}
            </button>
          )}
          <details open className={styles.layers}>
            <summary>
              <Layers3 size={17} aria-hidden /> Слои
            </summary>
            <label>
              <input
                type="checkbox"
                checked={fields}
                onChange={(event) => setFields(event.target.checked)}
              />
              <i className={styles.fieldDot} />
              Контуры полей
            </label>
            <label>
              <input
                type="checkbox"
                checked={samples}
                onChange={(event) => setSamples(event.target.checked)}
              />
              <i className={styles.sampleDot} />
              Точки проб
            </label>
            {readResults && (
              <label>
                <input
                  type="checkbox"
                  checked={results}
                  onChange={(event) => setResults(event.target.checked)}
                />
                <i className={styles.approvedDot} />
                Утверждённые измерения
              </label>
            )}
            {fields && (
              <label className={styles.opacity}>
                <span>Прозрачность контура</span>
                <input
                  type="range"
                  min={0}
                  max={80}
                  step={5}
                  value={opacity}
                  onChange={(event) => setOpacity(Number(event.target.value))}
                />
              </label>
            )}
            {(samples || results) && (
              <div className={styles.sampleFilters}>
                <label>
                  Материал
                  <select
                    value={material}
                    onChange={(event) => setMaterial(event.target.value)}
                  >
                    <option value="">Все материалы</option>
                    {sampleTypes.map((option) => (
                      <option key={option} value={option}>
                        {statusText(option, language)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Дата отбора
                  <input
                    type="date"
                    value={sampleDate}
                    onChange={(event) => setSampleDate(event.target.value)}
                  />
                </label>
              </div>
            )}
          </details>
          <section className={styles.objects} aria-label="Список объектов">
            <h2>
              Объекты <span>{visible.length}</span>
            </h2>
            {visible.length > 0 ? (
              <ul aria-label="Объекты карты">
                {visible.map(({ properties }) => (
                  <li
                    key={`${properties.kind}-${properties.id}`}
                    data-selected={chosen?.id === properties.id || undefined}
                  >
                    <div>
                      <Link href={objectPath(base, properties)}>
                        {properties.code}
                      </Link>
                      <small>
                        {properties.name ?? kindLabel[properties.kind]}
                        {properties.farm && ` · ${properties.farm}`}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Показать ${properties.code} на карте`}
                      aria-pressed={chosen?.id === properties.id}
                      onClick={() => locate(properties)}
                    >
                      <Crosshair size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                {search
                  ? "Объекты по запросу не найдены."
                  : "В выбранных слоях нет объектов."}
              </p>
            )}
          </section>
        </aside>

        <section className={styles.viewport} aria-label="Рабочая карта">
          <div className={styles.mapToolbar}>
            <label>
              Подложка
              <select
                value={baseMap}
                onChange={(event) => setBaseMap(event.target.value as BaseMap)}
              >
                {Object.keys(baseMaps).map((key) => (
                  <option key={key} value={key}>
                    {baseLabels[key as BaseMap]}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.mapActions}>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setFit((value) => value + 1)}
              >
                <Scan size={17} />
                Все объекты
              </button>
              <button
                type="button"
                className={`button ${points ? "button-primary" : "button-secondary"}`}
                aria-pressed={points !== null}
                onClick={() => setPoints(points ? null : [])}
              >
                <Ruler size={17} />
                Расстояние
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => exportGeoJson(data)}
                disabled={data.features.length === 0}
              >
                <Download size={17} />
                Скачать GeoJSON
              </button>
            </div>
          </div>
          <div className={styles.canvas}>
            <FarmMap
              data={data}
              dark={baseMap === "dark"}
              base={baseMap}
              select={select}
              selection={chosen ?? null}
              zoomToSelection={zoom}
              fitRequest={fit}
              focus={focus}
              fillOpacity={opacity / 100}
              labels={labels}
              showCoordinates
              sketch={
                points && {
                  points,
                  add: (coordinate) =>
                    setPoints((current) => current && [...current, coordinate]),
                }
              }
            />
            {chosen && (
              <section
                className={styles.inspector}
                aria-label="Выбранный объект"
              >
                <header>
                  <div>
                    <small>{kindLabel[chosen.kind]}</small>
                    <h2>{chosen.name ?? chosen.code}</h2>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => select(null)}
                    aria-label="Закрыть карточку"
                  >
                    <X size={18} />
                  </button>
                </header>
                <dl>
                  {chosen.farm && (
                    <div>
                      <dt>Хозяйство</dt>
                      <dd>{chosen.farm}</dd>
                    </div>
                  )}
                  {chosen.field && (
                    <div>
                      <dt>Поле</dt>
                      <dd>{chosen.field}</dd>
                    </div>
                  )}
                  {chosen.areaHa !== undefined && (
                    <div>
                      <dt>Площадь контура</dt>
                      <dd>{area.format(chosen.areaHa)} га</dd>
                    </div>
                  )}
                  {chosen.observedAt && (
                    <div>
                      <dt>Дата отбора</dt>
                      <dd>{formatBishkekDate(chosen.observedAt, language)}</dd>
                    </div>
                  )}
                  {chosen.latitude !== undefined &&
                    chosen.longitude !== undefined && (
                      <div>
                        <dt>Координаты</dt>
                        <dd>
                          {chosen.latitude.toFixed(6)},{" "}
                          {chosen.longitude.toFixed(6)}
                        </dd>
                      </div>
                    )}
                  {chosen.measurements && (
                    <div>
                      <dt>Измерений по фильтру</dt>
                      <dd>{chosen.measurements.length}</dd>
                    </div>
                  )}
                </dl>
                <Link
                  href={objectPath(base, chosen)}
                  className="button button-primary"
                >
                  Открыть карточку
                  <ArrowUpRight size={16} />
                </Link>
                {editFields && chosen.kind === "field" && (
                  <Link
                    href={`${objectPath(base, chosen)}?draw=1`}
                    className="button button-secondary"
                  >
                    Рисовать контур
                  </Link>
                )}
              </section>
            )}
            {points && (
              <div className={styles.distance} role="status">
                {points.length < 2
                  ? "Укажите точки на карте"
                  : `${area.format(length >= 1000 ? length / 1000 : length)} ${length >= 1000 ? "км" : "м"}`}
                {points.length > 0 && (
                  <button type="button" onClick={() => setPoints([])}>
                    Сбросить
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
      {readResults && results && (
        <>
          <section
            className={`panel ${styles.filters}`}
            aria-label="Фильтры утверждённых измерений"
          >
            <ApprovedResultFilters
              language={language}
              options={measurementFilterOptions(
                measuredPoints,
                gisLocale(language),
              )}
              filters={filter}
              change={(key, value) =>
                setFilter((current) => ({ ...current, [key]: value }))
              }
            />
            {values.data?.limited && (
              <small>
                Показано до 5 000 последних измерений по объектам карты.
              </small>
            )}
            <button
              type="button"
              className="button button-secondary"
              disabled={filteredPoints.length === 0}
              onClick={() =>
                downloadReportCsv("agroscan-gis-measurements", [
                  [
                    "Проба",
                    "Материал",
                    "Показатель",
                    "Квалификатор",
                    "Значение",
                    "Единица",
                    "Методика",
                    "Измерено",
                    "Утверждено",
                  ],
                  ...filteredPoints.flatMap(
                    ({ sample, review, measurements }) =>
                      measurements.map((reading) => [
                        sample.code,
                        statusText(sample.type, language),
                        reading.analyte,
                        reading.qualifier,
                        reading.value,
                        reading.unit,
                        reading.method,
                        reading.measuredAt,
                        review.createdAt,
                      ]),
                  ),
                ])
              }
            >
              Скачать измерения CSV
            </button>
          </section>
          <ApprovedResultTable
            language={language}
            points={filteredPoints}
            selection={chosen ?? null}
            select={locate}
            loading={approvedIds.length > 0 && values.isPending}
            error={values.isError}
            retry={() => void values.refetch()}
          />
        </>
      )}
    </>
  );
}
