import { area } from "@turf/area";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { Field, Sample } from "@/domain";

export type MapItem = {
  kind: "field" | "sample" | "approved-sample";
  id: string;
};
export type MapProperties = MapItem & {
  code: string;
  name?: string;
  farm?: string;
  field?: string;
  areaHa?: number;
  latitude?: number;
  longitude?: number;
  observedAt?: string;
  material?: Sample["type"];
  approvedAt?: string;
  measurements?: {
    analyte: string;
    value: number;
    unit: string;
    method: string;
    qualifier?: string;
    measuredAt: string;
  }[];
};
export type FarmFeatures = FeatureCollection<Geometry, MapProperties>;
type Coordinate = [number, number];

function location(
  longitude?: number,
  latitude?: number,
): Coordinate | undefined {
  if (
    longitude === undefined ||
    latitude === undefined ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    Math.abs(longitude) > 180 ||
    Math.abs(latitude) > 90
  )
    return;
  return [longitude, latitude];
}

export function fieldAreaHa(field: Pick<Field, "boundary">) {
  return field.boundary ? area(field.boundary) / 10_000 : undefined;
}

export function createFarmFeatures(
  fields: readonly Field[],
  samples: readonly Sample[],
): FarmFeatures {
  const features: Feature<Geometry, MapProperties>[] = [];
  for (const field of fields) {
    if (field.archivedAt || field.status === "archived") continue;
    const coordinates = location(field.longitude, field.latitude);
    const geometry =
      field.boundary ??
      (coordinates ? { type: "Point" as const, coordinates } : undefined);
    if (geometry)
      features.push({
        type: "Feature",
        geometry,
        properties: { kind: "field", id: field.id, code: field.code },
      });
  }
  const fieldIds = new Set(
    fields
      .filter((field) => !field.archivedAt && field.status !== "archived")
      .map(({ id }) => id),
  );
  for (const sample of samples) {
    const coordinates = location(sample.longitude, sample.latitude);
    if (
      !coordinates ||
      sample.archivedAt ||
      sample.status === "archived" ||
      !fieldIds.has(sample.fieldId)
    )
      continue;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates },
      properties: { kind: "sample", id: sample.id, code: sample.code },
    });
  }
  return { type: "FeatureCollection", features };
}

export function geometryPositions(geometry: Geometry): number[][] {
  switch (geometry.type) {
    case "Point":
      return [geometry.coordinates];
    case "MultiPoint":
    case "LineString":
      return geometry.coordinates;
    case "Polygon":
    case "MultiLineString":
      return geometry.coordinates.flat();
    case "MultiPolygon":
      return geometry.coordinates.flat(2);
    case "GeometryCollection":
      return geometry.geometries.flatMap(geometryPositions);
  }
}
