import type { GeoJSONSource, Map, Marker } from "maplibre-gl";
import { choose, type Language } from "@/locales/messages";
import {
  regions,
  languageIndex,
  regionById,
  villages,
  findVillage,
  type RegionId,
} from "./catalog";
import paths from "./atlas-paths.json";
// Label anchors in the same equirectangular frame as the NASA mosaic and boundaries.
const anchors: Record<RegionId, [number, number]> = {
  Chui: [74.55, 42.75],
  Naryn: [75.65, 41.38],
  Talas: [72.42, 42.53],
  "Issyk-Kul": [78.18, 42.3],
  Osh: [73.22, 40.18],
  "Jalal-Abad": [72.83, 41.57],
  Batken: [70.58, 39.98],
};

type Point = [number, number];
const areas = regions.map(([id]) => {
  const rings = paths[id]
    .split("M")
    .slice(1)
    .map((part) => {
      const ring = part
        .replace("Z", "")
        .split("L")
        .map((pair) => {
          const [x, y] = pair.split(",").map(Number);
          return [68.4 + (x * 12.6) / 1000, 43.65 - (y * 4.85) / 514] as Point;
        });
      return [...ring, ring[0]];
    });
  return {
    type: "Feature" as const,
    properties: { id },
    geometry: {
      type: "MultiPolygon" as const,
      coordinates: rings.map((r) => [r]),
    },
  };
});
function bounds(points: Point[]): [Point, Point] {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
}
export function navigateAtlas(
  map: Map,
  Pin: typeof Marker,
  region: string,
  district: string,
  village: string,
  language: Language,
  select: (id: string) => void,
  gps?: Point,
) {
  const area = areas.find((a) => a.properties.id === region);
  const local = findVillage(region, district, village);
  const places = villages(region, district);
  const src = "kg-areas";
  if (!map.getSource(src)) {
    map.addSource(src, {
      type: "geojson",
      data: { type: "FeatureCollection", features: areas },
    });
    map.addLayer({
      id: src,
      type: "fill",
      source: src,
      paint: { "fill-color": "#d0f093", "fill-opacity": 0.06 },
    });
    map.addLayer({
      id: "kg-lines",
      type: "line",
      source: src,
      maxzoom: 11,
      paint: { "line-color": "#fff6d0", "line-width": 1.4 },
    });
  }
  map.setPaintProperty(
    src,
    "fill-opacity",
    local || district ? 0 : ["case", ["==", ["get", "id"], region], 0.2, 0.04],
  );
  const pins: Marker[] = [];
  if (!district)
    for (const [id, pos] of Object.entries(anchors)) {
      const name = regionById(id)?.[languageIndex[language]];
      const el = document.createElement("button");
      el.className = "kg-pin";
      el.textContent = name ?? id;
      el.type = "button";
      el.setAttribute("aria-pressed", String(id === region));
      el.onclick = (e) => {
        e.stopPropagation();
        select(id);
      };
      pins.push(new Pin({ element: el }).setLngLat(pos).addTo(map));
    }
  if (local && !gps) {
    const el = document.createElement("span");
    el.className = "kg-village";
    el.textContent = local[languageIndex[language]];
    pins.push(
      new Pin({ element: el, anchor: "bottom", offset: [0, -12] })
        .setLngLat([local[4], local[5]])
        .addTo(map),
    );
  }
  const click = map.on("click", src, (e) => {
    const id = e.features?.[0]?.properties.id;
    if (!district && id && id !== region) select(id);
  });
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const first = !map.getSource("kg-detail");
  if (first) {
    map.addSource("kg-detail", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    for (const [id, width, color] of [
      ["kg-shadow", 5, "#122c24"],
      ["kg-outline", 2.5, "#dfff86"],
    ] as const) {
      map.addLayer({
        id,
        type: "line",
        source: "kg-detail",
        paint: {
          "line-color": color,
          "line-width": width,
          "line-opacity": ["case", ["get", "selected"], 0.95, 0.32],
        },
      });
    }
  }
  const source = map.getSource<GeoJSONSource>("kg-detail")!;
  const controller = new AbortController();
  const duration = reduced || first ? 0 : local ? 1550 : district ? 1250 : 1100;
  const easing = (t: number) => t * t * (3 - 2 * t);
  const selectedId = local?.[0] || district;
  const subtitle = (text: string) => {
    const el = document.createElement("small");
    el.className = "kg-note";
    el.textContent = text;
    map.getContainer().appendChild(el);
    controller.signal.addEventListener("abort", () => el.remove());
  };
  void source.setData({ type: "FeatureCollection", features: [] });
  let manual = false;
  const gesture = map.on("movestart", (e) => {
    if (e.originalEvent) manual = true;
  });
  const started = performance.now();
  if (area) {
    const key = local ? district : "region-" + area.properties.id;
    fetch("/regions/borders/" + encodeURIComponent(key) + ".json", {
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const borders: Record<string, GeoJSON.MultiPolygon | GeoJSON.Polygon> =
          await r.json();
        if (controller.signal.aborted) return;
        const features = Object.entries(borders)
          .filter(([id]) => !selectedId || id === selectedId)
          .map(([id, geometry]) => ({
            type: "Feature" as const,
            properties: { selected: id === selectedId },
            geometry,
          }));
        void source.setData({ type: "FeatureCollection", features });
        const shape = borders[selectedId];
        if (shape && !manual && !gps) {
          const coords =
            shape.type === "Polygon"
              ? shape.coordinates.flat()
              : shape.coordinates.flat(2);
          map.fitBounds(bounds(coords.map(([x, y]) => [x, y])), {
            padding: { top: 62, right: 52, bottom: 78, left: 28 },
            maxZoom: local ? 15 : 11,
            curve: 1.12,
            easing,
            duration: duration
              ? Math.max(420, duration - (performance.now() - started))
              : 0,
          });
        }
        if (!features.length)
          subtitle(
            choose(
              language,
              "Граница села не найдена",
              "Айылдын чеги табылган жок",
              "Village boundary unavailable",
            ),
          );
        else if (!local && district === "Manas")
          subtitle("geoBoundaries · 2010");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          subtitle(
            choose(
              language,
              "Контуры недоступны",
              "Чектер жеткиликсиз",
              "Boundaries unavailable",
            ),
          );
      });
  }
  map.stop();
  if (local) {
    map.flyTo({
      center: gps ?? [local[4], local[5]],
      zoom: gps ? 16 : 14,
      duration,
      easing,
      curve: 1.18,
    });
  } else {
    const points: Point[] = places.length
      ? places.map((v) => [v[4], v[5]])
      : (area ? [area] : areas).flatMap((a) => a.geometry.coordinates.flat(2));
    map.fitBounds(bounds(points), {
      linear: false,
      easing,
      curve: 1.12,
      padding: Math.min(50, map.getContainer().clientWidth * 0.09),
      maxZoom: district ? 11 : area ? 8.6 : 7,
      duration,
    });
  }
  return () => {
    controller.abort();
    gesture.unsubscribe();
    click.unsubscribe();
    pins.forEach((pin) => pin.remove());
  };
}
