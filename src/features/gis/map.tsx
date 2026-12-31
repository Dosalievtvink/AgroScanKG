"use client";

import { useSettings } from "@/providers/settings";
import { messages } from "@/locales/messages";
import { displayContours } from "./display-contours";
import { useEffect, useRef, useState } from "react";
import {
  FullscreenControl,
  GeolocateControl,
  GeoJSONSource,
  LngLatBounds,
  Map,
  Marker,
  NavigationControl,
  ScaleControl,
  type ExpressionSpecification,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import {
  geometryPositions,
  type FarmFeatures,
  type MapItem,
  type MapProperties,
} from "./geometry";
import {
  baseMaps,
  imagerySource,
  sketchSource,
  fieldSource,
  mapStyle,
  selectableLayers,
  type BaseMap,
} from "./map-style";
import styles from "./workspace.module.css";
import { polygonFromVertices } from "./work-geometry";

export type Coordinate = [longitude: number, latitude: number];
const defaultCenter: Coordinate = [74.6, 42.86];

function showFeatures(
  map: Map,
  features: readonly Feature<Geometry, MapProperties>[],
) {
  const bounds = new LngLatBounds();
  for (const { geometry } of features) {
    for (const [longitude, latitude] of geometryPositions(geometry)) {
      if (Number.isFinite(longitude) && Number.isFinite(latitude))
        bounds.extend([longitude, latitude]);
    }
  }
  if (bounds.isEmpty()) map.jumpTo({ center: defaultCenter, zoom: 7 });
  else map.fitBounds(bounds, { padding: 58, maxZoom: 17, duration: 0 });
}

type Props = {
  data: FarmFeatures;
  dark: boolean;
  selection: MapItem | null;
  select: (item: MapItem) => void;
  zoomToSelection: number;
  labels: {
    map: string;
    unavailable: string;
    loading?: string;
    fallback?: string;
    location?: string;
    full?: string;
    exit?: string;
  };
  base?: BaseMap;
  fitRequest?: number;
  navigateMap?: (map: Map, marker: typeof Marker) => () => void;
  villageCenter?: Coordinate;
  initialFitFeatures?: FarmFeatures["features"];
  focus?: Coordinate | null;
  fillOpacity?: number;
  showCoordinates?: boolean;
  sketch?: {
    points: readonly Coordinate[];
    add: (coordinate: Coordinate) => void;
    polygon?: boolean;
  } | null;
};

export default function FarmMap({
  data,
  dark,
  selection,
  select,
  zoomToSelection,
  labels,
  base,
  fitRequest = 0,
  initialFitFeatures,
  villageCenter,
  navigateMap,
  focus,
  fillOpacity = 0.25,
  showCoordinates = false,
  sketch,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapShell = useRef<HTMLDivElement>(null);
  const coordinates = useRef<HTMLSpanElement>(null);
  const instance = useRef<Map | null>(null);
  const pointer = useRef({ select, sketch });
  const lastFit = useRef(-1);
  const lastZoom = useRef(0);
  const retryLabel = useSettings((state) => messages[state.language].retry);
  const [retry, setRetry] = useState(0);
  const [styleEpoch, setStyleEpoch] = useState(0);
  const [failed, setFailed] = useState(false);
  const [background, setBackground] = useState<
    "loading" | "ready" | "fallback"
  >("loading");
  const currentBase = base ?? "satellite";
  const { location, full, exit } = labels;

  useEffect(() => {
    pointer.current = { select, sketch };
  }, [select, sketch]);

  useEffect(() => {
    if (!container.current) return;
    let mounted = true;
    let map: Map;
    try {
      map = new Map({
        container: container.current,
        center: defaultCenter,
        zoom: 7,
        maxZoom: 20,
        attributionControl: { compact: true },
        renderWorldCopies: false,
        dragRotate: false,
        pitchWithRotate: false,
        style: mapStyle(false),
        locale: {
          "GeolocateControl.FindMyLocation": location ?? "Find my location",
          "FullscreenControl.Enter": full ?? "Full screen",
          "FullscreenControl.Exit": exit ?? "Exit full screen",
        },
      });
    } catch {
      queueMicrotask(() => {
        if (mounted) setFailed(true);
      });
      return () => {
        mounted = false;
      };
    }
    instance.current = map;
    lastFit.current = -1;
    lastZoom.current = 0;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.addControl(
      new FullscreenControl({ container: mapShell.current ?? undefined }),
      "top-right",
    );
    map.addControl(
      new GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        fitBoundsOptions: { maxZoom: 16 },
      }),
      "top-right",
    );
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
    map.on("style.load", () => setStyleEpoch((value) => value + 1));
    map.on("mousemove", ({ lngLat }) => {
      if (coordinates.current)
        coordinates.current.textContent = `${lngLat.lat.toFixed(5)}, ${lngLat.wrap().lng.toFixed(5)}`;
    });
    map.on("click", ({ point, lngLat }) => {
      if (pointer.current.sketch) {
        pointer.current.sketch.add([lngLat.wrap().lng, lngLat.lat]);
        return;
      }
      const layers = selectableLayers.filter((id) => map.getLayer(id));
      if (layers.length === 0) return;
      const hit = map.queryRenderedFeatures(point, { layers })[0]?.properties;
      if (
        hit &&
        typeof hit.id === "string" &&
        ["sample", "field", "approved-sample"].includes(hit.kind)
      ) {
        pointer.current.select({ id: hit.id, kind: hit.kind });
      }
    });
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(container.current);
    return () => {
      mounted = false;
      resize.disconnect();
      instance.current = null;
      map.remove();
    };
  }, [location, full, exit]);

  useEffect(() => {
    const map = instance.current;
    if (!map) return;
    const controller = new AbortController();
    const url = baseMaps[currentBase];
    if (url && typeof url !== "string") {
      setBackground("loading");
      let active = true;
      const fallback = () => {
        if (!active) return;
        active = false;
        clearTimeout(timer);
        map.setStyle(mapStyle(dark), { diff: false });
        setBackground("fallback");
      };
      const timer = setTimeout(fallback, 15000);

      const loaded = map.on("sourcedata", (event) => {
        if (
          active &&
          event.sourceId === imagerySource &&
          event.tile?.state === "loaded"
        ) {
          clearTimeout(timer);
          setBackground("ready");
        }
      });
      map.setStyle(mapStyle(true, url), { diff: false });
      return () => {
        active = false;
        clearTimeout(timer);
        loaded.unsubscribe();
      };
    }
    const timeout = setTimeout(() => controller.abort("timeout"), 9000);
    void (async () => {
      if (!url) {
        map.setStyle(mapStyle(dark), { diff: false });
        setBackground("ready");
        return;
      }
      setBackground("loading");
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Basemap unavailable");
        const style = (await response.json()) as StyleSpecification;
        if (controller.signal.aborted) return;
        map.setStyle(mapStyle(dark, style), { diff: false });
        setBackground("ready");
      } catch {
        if (controller.signal.aborted && controller.signal.reason !== "timeout")
          return;
        map.setStyle(mapStyle(dark), { diff: false });
        setBackground("fallback");
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      clearTimeout(timeout);
      controller.abort("cleanup");
    };
  }, [currentBase, dark, location, full, exit, retry]);

  useEffect(() => {
    const map = instance.current;
    const source = map?.getSource<GeoJSONSource>(fieldSource);
    if (!map || !source || !styleEpoch) return;
    void source.setData(displayContours(data));
    if (!navigateMap && lastFit.current !== fitRequest) {
      if (villageCenter) map.jumpTo({ center: villageCenter, zoom: 13 });
      else
        showFeatures(
          map,
          lastFit.current < 0 && initialFitFeatures?.length
            ? initialFitFeatures
            : data.features,
        );
      lastFit.current = fitRequest;
    }
  }, [
    data,
    fitRequest,
    initialFitFeatures,
    villageCenter,
    styleEpoch,
    navigateMap,
  ]);
  useEffect(() => {
    const map = instance.current;
    if (map && styleEpoch && navigateMap && map.getSource(fieldSource))
      return navigateMap(map, Marker);
  }, [navigateMap, styleEpoch]);

  useEffect(() => {
    const map = instance.current;
    if (!map || !styleEpoch || !map.getLayer("agro-selected-line")) return;
    const condition: ExpressionSpecification = [
      "all",
      ["==", ["get", "id"], selection?.id ?? ""],
      ["==", ["get", "kind"], selection?.kind ?? ""],
    ];
    map.setFilter("agro-selected-line", [
      "all",
      ["==", ["geometry-type"], "Polygon"],
      condition,
    ]);
    map.setFilter("agro-selected-point", [
      "all",
      ["==", ["geometry-type"], "Point"],
      condition,
    ]);
    map.setPaintProperty("agro-field-fill", "fill-opacity", fillOpacity);
  }, [selection, fillOpacity, styleEpoch]);

  useEffect(() => {
    if (
      !instance.current ||
      !styleEpoch ||
      !selection ||
      !zoomToSelection ||
      lastZoom.current === zoomToSelection
    )
      return;
    const feature = data.features.find(
      ({ properties }) =>
        properties.id === selection.id && properties.kind === selection.kind,
    );
    if (feature) {
      showFeatures(instance.current, [feature]);
      lastZoom.current = zoomToSelection;
    }
  }, [data, styleEpoch, selection, zoomToSelection]);

  useEffect(() => {
    const map = instance.current;
    if (!focus || !map) return;
    map.jumpTo({ center: focus, zoom: 15 });
    const marker = new Marker({ color: "#167451" }).setLngLat(focus).addTo(map);
    return () => {
      marker.remove();
    };
  }, [focus]);

  useEffect(() => {
    const map = instance.current;
    const source = map?.getSource<GeoJSONSource>(sketchSource);
    if (!map || !source || !styleEpoch) return;
    const points = [...(sketch?.points ?? [])];
    const polygon = sketch?.polygon ? polygonFromVertices(points) : null;
    const collection: FeatureCollection = {
      type: "FeatureCollection",
      features: points.map((coordinate) => ({
        type: "Feature",
        properties: {},
        geometry: { type: "Point", coordinates: coordinate },
      })),
    };
    if (polygon)
      collection.features.unshift({
        type: "Feature",
        properties: {},
        geometry: polygon,
      });
    if (points.length > 1)
      collection.features.push({
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: polygon?.coordinates[0] ?? points,
        },
      });
    void source.setData(collection);
    map.getCanvas().style.cursor = sketch ? "crosshair" : "";
  }, [sketch, styleEpoch]);

  return (
    <div ref={mapShell} className={styles.mapShell}>
      {failed ? (
        <p className={styles.fallback} role="status">
          {labels.unavailable}
        </p>
      ) : (
        <>
          <div
            ref={container}
            className={styles.map}
            role="region"
            aria-label={labels.map}
            data-basemap={background === "ready" ? currentBase : background}
          />
          {background !== "ready" && (
            <p className={styles.mapNotice} role="status">
              {background === "loading"
                ? (labels.loading ?? "Загрузка подложки…")
                : (labels.fallback ??
                  "Подложка недоступна. Показаны данные AgroScanKG.")}
              {background === "fallback" && (
                <button
                  type="button"
                  className="button button-secondary"
                  style={{ pointerEvents: "auto" }}
                  onClick={() => setRetry((n) => n + 1)}
                >
                  {retryLabel}
                </button>
              )}
            </p>
          )}
          {showCoordinates && (
            <div
              className={styles.mapCoordinates}
              aria-label="Координаты курсора"
            >
              <span ref={coordinates}>—</span>
              <span>WGS 84</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
