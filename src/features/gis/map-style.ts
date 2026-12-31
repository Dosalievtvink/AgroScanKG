import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";

export const imagerySource = "world-imagery";
export const satelliteStyle: StyleSpecification = {
  version: 8,
  sources: {
    [imagerySource]: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false",
      ],
      tileSize: 256,
      maxzoom: 17,
      attribution:
        '<a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9">Esri World Imagery</a> · Vantor, Earthstar Geographics, GIS User Community',
    },
  },
  layers: [
    {
      id: "imagery-background",
      type: "background",
      paint: { "background-color": "#253228" },
    },
    { id: imagerySource, type: "raster", source: imagerySource },
  ],
};

export const baseMaps = {
  satellite: satelliteStyle,
  streets: "https://tiles.openfreemap.org/styles/liberty",
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
  local: null,
} as const;
export type BaseMap = keyof typeof baseMaps;
export const fieldSource = "agroscan-objects";
export const sketchSource = "agroscan-sketch";
export const selectableLayers = [
  "agro-field-fill",
  "agro-field-outline",
  "agro-field-point",
  "agro-sample",
  "agro-approved",
];
const noSelection: ExpressionSpecification = ["==", ["get", "id"], ""];

export function mapStyle(
  dark: boolean,
  base?: StyleSpecification,
): StyleSpecification {
  const boundaries: StyleSpecification["layers"] = [
    {
      id: "agro-field-fill",
      type: "fill",
      source: fieldSource,
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": "#26a979", "fill-opacity": 0.25 },
    },
    {
      id: "agro-field-halo",
      type: "line",
      source: fieldSource,
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "line-color": dark ? "#112619" : "#ffffff", "line-width": 5 },
    },
    {
      id: "agro-field-outline",
      type: "line",
      source: fieldSource,
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "line-color": dark ? "#83e6ae" : "#167451", "line-width": 2.5 },
    },
  ];
  const markers: StyleSpecification["layers"] = [
    {
      id: "agro-field-point",
      type: "circle",
      source: fieldSource,
      filter: [
        "all",
        ["==", ["geometry-type"], "Point"],
        ["==", ["get", "kind"], "field"],
      ],
      paint: {
        "circle-color": "#167451",
        "circle-radius": 6,
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
    },
    {
      id: "agro-sample",
      type: "circle",
      source: fieldSource,
      filter: ["==", ["get", "kind"], "sample"],
      paint: {
        "circle-color": "#bd550a",
        "circle-radius": 6,
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
    },
    {
      id: "agro-approved",
      type: "circle",
      source: fieldSource,
      filter: ["==", ["get", "kind"], "approved-sample"],
      paint: {
        "circle-color": "#2469d1",
        "circle-radius": 7,
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
    },
    {
      id: "agro-selected-line",
      type: "line",
      source: fieldSource,
      filter: ["all", ["==", ["geometry-type"], "Polygon"], noSelection],
      layout: { "line-join": "round" },
      paint: { "line-color": dark ? "#c6ffe0" : "#093c2e", "line-width": 3 },
    },
    {
      id: "agro-selected-point",
      type: "circle",
      source: fieldSource,
      filter: ["all", ["==", ["geometry-type"], "Point"], noSelection],
      paint: {
        "circle-color": "#143b45",
        "circle-radius": 10,
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 3,
      },
    },
    {
      id: "agro-polygon-preview",
      type: "fill",
      source: sketchSource,
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": "#7844ce", "fill-opacity": 0.24 },
    },
    {
      id: "agro-sketch-line",
      type: "line",
      source: sketchSource,
      filter: ["==", ["geometry-type"], "LineString"],
      paint: {
        "line-color": dark ? "#fdbf47" : "#673ac1",
        "line-width": 4,
        "line-dasharray": [2, 1],
      },
    },
    {
      id: "agro-sketch-point",
      type: "circle",
      source: sketchSource,
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-color": "#673ac1",
        "circle-radius": 5,
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
    },
  ];
  const original: StyleSpecification = base ?? {
    version: 8,
    sources: {},
    layers: [
      {
        id: "agro-background",
        type: "background",
        paint: { "background-color": dark ? "#18251e" : "#e7efe7" },
      },
    ],
  };
  const firstLabel = original.layers.findIndex(
    (layer) => layer.type === "symbol",
  );
  const boundariesIndex = firstLabel < 0 ? original.layers.length : firstLabel;
  return {
    ...original,
    sources: {
      ...original.sources,
      [fieldSource]: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      },
      [sketchSource]: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      },
    },
    layers: [
      ...original.layers.slice(0, boundariesIndex),
      ...boundaries,
      ...original.layers.slice(boundariesIndex),
      ...markers,
    ],
  };
}
