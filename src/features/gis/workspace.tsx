"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowUpRight,
  Download,
  Focus,
  Layers2,
  MapPin,
  Search,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { choose, messages } from "@/locales/messages";
import {
  can,
  canReadApprovedResults,
  type ApprovedSampleResult,
} from "@/domain";
import { useWorkspace } from "@/providers/workspace";
import { useSettings } from "@/providers/settings";
import { findVillage } from "@/features/regions/catalog";
import { repository } from "@/repositories";
import chuyBoundaries from "@/repositories/chuy-fields.geojson.json";
import { exportGeoJson } from "./geojson-download";
import type { Coordinate } from "./map";
import type { BaseMap } from "./map-style";
import { readCoordinate } from "./work-geometry";
import {
  createApprovedPoints,
  emptyMeasurementFilters,
  filterApprovedPoints,
  measurementFilterOptions,
  type MeasurementFilters,
} from "./approved-points";
import {
  ApprovedResultFilters,
  ApprovedResultTable,
  formatBishkekDate,
  gisLocale,
} from "./approved-results";
import {
  createFarmFeatures,
  fieldAreaHa,
  type FarmFeatures,
  type MapItem,
} from "./geometry";
import styles from "./workspace.module.css";

const chuyFieldIds = new Set(chuyBoundaries.features.map(({ id }) => id));

const FarmMap = dynamic(() => import("./map"), { ssr: false });
const noApprovedResults: readonly ApprovedSampleResult[] = [];

export function GisWorkspace({ fieldId }: { fieldId?: string }) {
  const { scope, language } = useWorkspace();
  const t = messages[language];
  if (!can(scope.role, "fields", "read"))
    return (
      <div className="panel dashboard-empty" role="status">
        {choose(
          language,
          "Для этой роли карта недоступна.",
          "Бул роль үчүн карта жеткиликсиз.",
          "This role cannot view the map.",
        )}
      </div>
    );
  return (
    <GisView
      key={`${scope.organizationId}:${scope.role}:${fieldId ?? ""}`}
      title={t.gis}
      fieldId={fieldId}
    />
  );
}

function GisView({ title, fieldId }: { title: string; fieldId?: string }) {
  const { data, language, scope, loading, error, refresh } = useWorkspace();
  const territory = useSettings((s) => s.territory);
  const village =
    !fieldId &&
    findVillage(territory.region, territory.district, territory.village);
  const villageCenter = useMemo<Coordinate | undefined>(
    () => (village ? [village[4], village[5]] : undefined),
    [village],
  );
  const theme = useSettings((state) => state.theme);
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const t = messages[language];
  const [samplesOn, setSamplesOn] = useState(true);
  const [fieldsOn, setFieldsOn] = useState(true);
  const [resultsOn, setResultsOn] = useState(Boolean(fieldId));
  const [filters, setFilters] = useState<MeasurementFilters>(
    emptyMeasurementFilters,
  );
  const [selection, setSelection] = useState<MapItem | null>(
    fieldId ? { id: fieldId, kind: "field" } : null,
  );
  const [samplePin, setSamplePin] = useState<{
    fieldId: string;
    position: Coordinate | null;
  } | null>(null);
  const [mapEpoch, setMapEpoch] = useState(0);
  const [zoom, setZoom] = useState(fieldId ? 1 : 0);
  const [objectQuery, setObjectQuery] = useState("");
  const [focus, setFocus] = useState<Coordinate | null>(null);
  const [base, setBase] = useState<BaseMap>("satellite");
  const readResults = canReadApprovedResults(scope.role);
  const showResults = readResults && resultsOn;
  const approved = useQuery({
    queryKey: [
      "workspace",
      scope.organizationId,
      "approved-map-results",
      scope.role,
      scope.customerId,
      scope.actorId,
    ],
    queryFn: () => repository.listApprovedResults(scope),
    enabled: showResults,
    staleTime: 0,
  });
  const complete = useMemo(
    () => createFarmFeatures(data.fields, data.samples),
    [data.fields, data.samples],
  );
  const initialFitFeatures = useMemo(
    () =>
      complete.features.filter(
        ({ properties }) =>
          properties.kind === "field" && chuyFieldIds.has(properties.id),
      ),
    [complete],
  );
  const fieldsWithoutGeometry = data.fields.filter(
    (item) =>
      !item.archivedAt &&
      item.status !== "archived" &&
      !item.boundary &&
      (item.latitude == null || item.longitude == null),
  );
  const filtered = useMemo<FarmFeatures>(
    () => ({
      type: "FeatureCollection",
      features: complete.features.filter(({ properties }) =>
        properties.kind === "field" ? fieldsOn : samplesOn,
      ),
    }),
    [complete, fieldsOn, samplesOn],
  );
  const snapshots =
    showResults && !approved.isError
      ? (approved.data ?? noApprovedResults)
      : noApprovedResults;
  const points = useMemo(
    () =>
      createApprovedPoints(
        fieldId
          ? snapshots.filter((result) => result.sample.fieldId === fieldId)
          : snapshots,
        complete,
        data.samples,
      ),
    [snapshots, fieldId, complete, data.samples],
  );
  const pointOptions = useMemo(
    () => measurementFilterOptions(points, gisLocale(language)),
    [points, language],
  );
  const visiblePoints = useMemo(
    () => filterApprovedPoints(points, filters),
    [points, filters],
  );
  const mapData = useMemo<FarmFeatures>(
    () =>
      visiblePoints.length
        ? {
            ...filtered,
            features: [
              ...filtered.features,
              ...visiblePoints.map(({ feature }) => feature),
            ],
          }
        : filtered,
    [filtered, visiblePoints],
  );
  const visibleSelection =
    selection &&
    mapData.features.some(
      ({ properties }) =>
        properties.id === selection.id && properties.kind === selection.kind,
    )
      ? selection
      : null;
  const field =
    visibleSelection?.kind === "field"
      ? data.fields.find(({ id }) => id === visibleSelection.id)
      : undefined;
  const sample =
    visibleSelection?.kind === "sample"
      ? data.samples.find(({ id }) => id === visibleSelection.id)
      : undefined;
  const approvedPoint =
    visibleSelection && visibleSelection.kind !== "field"
      ? visiblePoints.find(({ sample }) => sample.id === visibleSelection.id)
      : undefined;
  const selectedItem = field ?? sample ?? approvedPoint?.sample;
  const canRegister = can(scope.role, "samples", "create");
  const pinMode =
    canRegister && field && samplePin?.fieldId === field.id ? samplePin : null;
  const format = new Intl.NumberFormat(gisLocale(language), {
    maximumFractionDigits: 2,
  });
  const calculated = field ? fieldAreaHa(field) : undefined;
  const showItem = (item: MapItem) => {
    setFocus(null);
    setSelection(item);
    setZoom((count) => count + 1);
  };
  const resultsLabel = local(
    "Утверждённые измерения",
    "Бекитилген өлчөөлөр",
    "Approved measurements",
  );
  const searchLabel = local(
    "Поле, проба или координаты",
    "Талаа, үлгү же координаттар",
    "Field, sample or coordinates",
  );
  const search = objectQuery.trim().toLocaleLowerCase(gisLocale(language));
  const coordinate = readCoordinate(objectQuery);
  const fieldNames = useMemo(
    () => new Map(data.fields.map(({ id, name }) => [id, name])),
    [data.fields],
  );
  const visibleObjects = search
    ? filtered.features.filter(({ properties }) => {
        const name =
          properties.kind === "field"
            ? fieldNames.get(properties.id)
            : undefined;
        return [properties.code, name].some((value) =>
          value?.toLocaleLowerCase(gisLocale(language)).includes(search),
        );
      })
    : filtered.features;

  return (
    <div className={`${styles.layout} ${styles.demoWorkspace}`}>
      <header className="dashboard-heading">
        <div>
          <h1>
            {title}
            {village
              ? " · " +
                village[language === "en" ? 3 : language === "ky" ? 2 : 1]
              : ""}
          </h1>
          <p>
            {local(
              "Границы полей и координаты отбора проб из реестров.",
              "Реестрдеги талаа чектери жана үлгү алуу координаттары.",
              "Field boundaries and sampling points from the workspace registers.",
            )}
          </p>
        </div>
        <button
          className="button button-secondary"
          disabled={!filtered.features.length}
          onClick={() => exportGeoJson(filtered)}
          title={local(
            "Выгрузка геометрии полей и проб",
            "Талаа жана үлгү геометриясын экспорттоо",
            "Export field and sample geometries",
          )}
        >
          <Download size={17} aria-hidden />
          GeoJSON
        </button>
      </header>
      <section className={"panel " + styles.workspace} aria-label={title}>
        <div className={styles.toolbar}>
          <label className={styles.basemapSelect}>
            {local("Подложка", "Карта негизи", "Basemap")}
            <select
              value={base}
              onChange={(event) => setBase(event.target.value as BaseMap)}
            >
              <option value="satellite">
                {local("Спутник", "Спутник", "Satellite")}
              </option>
              <option value="streets">
                {local("Улицы", "Көчөлөр", "Streets")}
              </option>
              <option value="light">
                {local("Светлая", "Жарык", "Light")}
              </option>
              <option value="dark">{local("Тёмная", "Караңгы", "Dark")}</option>
              <option value="local">
                {local(
                  "Контуры и точки",
                  "Контурлар жана чекиттер",
                  "Contours and points",
                )}
              </option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={fieldsOn}
              onChange={(event) => {
                setFieldsOn(event.target.checked);
                setZoom(0);
              }}
            />
            <Layers2 size={16} aria-hidden />
            {t.fields}
          </label>
          <label>
            <input
              type="checkbox"
              checked={samplesOn}
              onChange={(event) => {
                setSamplesOn(event.target.checked);
                setZoom(0);
              }}
            />
            <MapPin size={16} aria-hidden />
            {t.samples}
          </label>
          {readResults && (
            <label>
              <input
                type="checkbox"
                checked={resultsOn}
                onChange={(event) => {
                  setResultsOn(event.target.checked);
                  setZoom(0);
                }}
              />
              <MapPin size={16} aria-hidden />
              {resultsLabel}
            </label>
          )}
          <button
            className="button button-secondary"
            onClick={() => {
              setSelection(null);
              setFocus(null);
              setZoom(0);
              setMapEpoch((value) => value + 1);
            }}
          >
            <Focus size={16} aria-hidden />
            {local("Показать всё", "Баарын көрсөтүү", "Show all")}
          </button>
        </div>
        {showResults && (
          <ApprovedResultFilters
            language={language}
            options={pointOptions}
            filters={filters}
            change={(key, value) => {
              setFilters((current) => ({ ...current, [key]: value }));
              setZoom(0);
            }}
          />
        )}
        {error ? (
          <div className="dashboard-empty" role="alert">
            <p>{error}</p>
            <button
              className="button button-secondary"
              onClick={() => void refresh()}
            >
              {t.retry}
            </button>
          </div>
        ) : loading ? (
          <p className="dashboard-empty" role="status">
            {t.loading}
          </p>
        ) : (
          <FarmMap
            key={theme + mapEpoch + (village ? village[0] : "")}
            villageCenter={villageCenter}
            data={mapData}
            dark={theme === "dark"}
            base={base}
            initialFitFeatures={initialFitFeatures}
            focus={focus}
            showCoordinates
            sketch={
              pinMode
                ? {
                    points: pinMode.position ? [pinMode.position] : [],
                    add: (position) =>
                      setSamplePin({ fieldId: pinMode.fieldId, position }),
                    polygon: false,
                  }
                : undefined
            }
            selection={visibleSelection}
            select={setSelection}
            zoomToSelection={zoom}
            labels={{
              map: title,
              location: local(
                "Моё местоположение",
                "Менин жайгашкан жерим",
                "My location",
              ),
              full: local("На весь экран", "Толук экран", "Full screen"),
              exit: local(
                "Выйти из полноэкранного режима",
                "Толук экрандан чыгуу",
                "Exit full screen",
              ),
              unavailable: local(
                "Карта недоступна на этом устройстве. Объекты доступны в списке ниже.",
                "Бул түзмөктө карта жеткиликсиз. Объекттер төмөнкү тизмеде.",
                "The map is unavailable on this device. Objects are listed below.",
              ),
            }}
          />
        )}
        <div className={styles.legend}>
          <span>
            <i className={styles.fieldDot} />
            {t.fields}
          </span>
          <span>
            <i className={styles.sampleDot} />
            {t.samples}
          </span>
          {showResults && (
            <span>
              <i className={styles.approvedDot} />
              {local(
                "Точки с утверждёнными измерениями",
                "Бекитилген өлчөөлөр бар чекиттер",
                "Points with approved measurements",
              )}
            </span>
          )}
          <small>
            {local(
              "Демонстрационные контуры и пробы",
              "Көрсөтмө контурлар жана үлгүлөр",
              "Demo boundaries and samples",
            )}
            {initialFitFeatures.length > 0 && (
              <>
                {" "}
                ·{" "}
                <a
                  href={chuyBoundaries.source.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  FTW 2025 · CC BY 4.0
                </a>
              </>
            )}
          </small>
        </div>
        {fieldsWithoutGeometry.length > 0 && (
          <details className={styles.legend}>
            <summary>
              {local(
                "Поля без подтверждённой географии",
                "Географиясы тастыкталбаган талаалар",
                "Fields without verified geography",
              )}{" "}
              · {fieldsWithoutGeometry.length}
            </summary>
            <ul>
              {fieldsWithoutGeometry.map(({ id, code, name }) => (
                <li key={id}>
                  <Link href={`/fields/${id}`}>
                    {code} · {name}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      {selectedItem && (
        <section
          className={`panel ${styles.selection}`}
          aria-label={local(
            "Выбранный объект",
            "Тандалган объект",
            "Selected object",
          )}
        >
          <div>
            <h2>{field?.name ?? sample?.code ?? approvedPoint?.sample.code}</h2>
            <p>
              {field
                ? field.code + " · " + field.crop
                : approvedPoint
                  ? resultsLabel
                  : t.samples}
            </p>
            {approvedPoint && (
              <p>
                {local("Дата утверждения", "Бекитилген күн", "Approval date")}{" "}
                {formatBishkekDate(approvedPoint.review.createdAt, language)}
              </p>
            )}
            {approvedPoint && (
              <ul>
                {approvedPoint.measurements.map((reading) => (
                  <li key={reading.id}>
                    {reading.analyte} ·{" "}
                    {reading.qualifier === "less-than"
                      ? "< "
                      : reading.qualifier === "greater-than"
                        ? "> "
                        : ""}
                    {format.format(reading.value)} {reading.unit}
                  </li>
                ))}
              </ul>
            )}
            {calculated !== undefined && field && (
              <p>
                {local(
                  "Площадь по контуру",
                  "Контур боюнча аянт",
                  "Boundary area",
                )}{" "}
                {format.format(calculated)} {local("га", "га", "ha")} ·{" "}
                {local("по реестру", "реестр боюнча", "register area")}{" "}
                {format.format(field.areaHa)} {local("га", "га", "ha")}
              </p>
            )}
            {field && canRegister && (
              <div>
                <button
                  className="button button-secondary"
                  onClick={() =>
                    setSamplePin(
                      pinMode ? null : { fieldId: field.id, position: null },
                    )
                  }
                >
                  {pinMode
                    ? local(
                        "Отменить выбор точки",
                        "Чекит тандоону жокко чыгаруу",
                        "Cancel point selection",
                      )
                    : local(
                        "Указать точку отбора",
                        "Үлгү алуу чекитин көрсөтүү",
                        "Choose sampling point",
                      )}
                </button>
                {pinMode &&
                  (pinMode.position ? (
                    <Link
                      className="button button-primary"
                      href={`/sampling/new?${new URLSearchParams({ field: field.id, lat: pinMode.position[1].toFixed(6), lng: pinMode.position[0].toFixed(6) })}`}
                    >
                      {local(
                        "Зарегистрировать пробу",
                        "Үлгүнү каттоо",
                        "Register sample",
                      )}
                    </Link>
                  ) : (
                    <p role="status">
                      {local(
                        "Укажите точку на карте.",
                        "Картадан чекитти көрсөтүңүз.",
                        "Choose a point on the map.",
                      )}
                    </p>
                  ))}
              </div>
            )}
          </div>
          <Link
            className="button button-secondary"
            href={
              (field ? "/fields/" : "/laboratory/samples/") + selectedItem.id
            }
          >
            {local("Открыть карточку", "Карточканы ачуу", "Open record")}
            <ArrowUpRight size={16} aria-hidden />
          </Link>
        </section>
      )}
      {showResults && (
        <ApprovedResultTable
          key={JSON.stringify(filters)}
          language={language}
          points={visiblePoints}
          loading={loading || approved.isPending}
          error={approved.isError}
          retry={() => void approved.refetch()}
          selection={visibleSelection}
          select={showItem}
        />
      )}
      <section
        className={`panel ${styles.selection} ${styles.demoObjects}`}
        aria-labelledby="gis-objects"
      >
        <div>
          <h2 id="gis-objects">
            {local("Объекты на карте", "Картадагы объекттер", "Map objects")}
          </h2>
          {filtered.features.length === 0 && !loading && (
            <p>
              {local(
                "Нет объектов с координатами в выбранных слоях.",
                "Тандалган катмарларда координаттары бар объекттер жок.",
                "No objects with coordinates in the selected layers.",
              )}
            </p>
          )}
        </div>
        <form
          className={styles.objectSearch}
          onSubmit={(event) => {
            event.preventDefault();
            if (coordinate) {
              setSelection(null);
              setFocus(coordinate);
            } else if (visibleObjects.length > 0)
              showItem(visibleObjects[0].properties);
          }}
        >
          <Search size={15} aria-hidden />
          <input
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={objectQuery}
            onChange={(event) => setObjectQuery(event.target.value)}
          />
        </form>
        {visibleObjects.length === 0 && search && !coordinate && (
          <p role="status">
            {local("Ничего не найдено", "Эч нерсе табылган жок", "No results")}
          </p>
        )}
        <ul className={styles.objects}>
          {visibleObjects.map(({ properties }) => (
            <li key={properties.kind + properties.id}>
              <button
                type="button"
                aria-pressed={
                  selection?.id === properties.id &&
                  selection?.kind === properties.kind
                }
                onClick={() => showItem(properties)}
              >
                {properties.kind === "field" ? (
                  <Layers2 size={15} aria-hidden />
                ) : (
                  <MapPin size={15} aria-hidden />
                )}
                {properties.code}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
