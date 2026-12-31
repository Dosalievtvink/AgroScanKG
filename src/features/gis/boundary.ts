import { area } from "@turf/area";
import { fieldBoundarySchema } from "@/domain/validation";
import type { FieldBoundary } from "@/domain";

export const maxBoundaryBytes = 250_000;

export function parseFieldGeoJson(text: string): FieldBoundary {
  if (new TextEncoder().encode(text).length > maxBoundaryBytes)
    throw new Error("size");
  let candidate: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (
    typeof candidate === "object" &&
    candidate !== null &&
    "type" in candidate &&
    candidate.type === "FeatureCollection"
  ) {
    const collection = "features" in candidate ? candidate.features : undefined;
    if (!Array.isArray(collection) || collection.length !== 1)
      throw new Error("collection");
    candidate = collection[0];
  }
  if (
    typeof candidate === "object" &&
    candidate !== null &&
    "type" in candidate &&
    candidate.type === "Feature"
  ) {
    candidate = "geometry" in candidate ? candidate.geometry : undefined;
  }
  const parsed = fieldBoundarySchema.safeParse(candidate);
  if (
    !parsed.success ||
    !Number.isFinite(area(parsed.data)) ||
    area(parsed.data) <= 0
  )
    throw new Error("geometry");
  return parsed.data;
}
