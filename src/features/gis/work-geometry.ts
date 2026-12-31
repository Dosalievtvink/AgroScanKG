import type { Coordinate } from "./map";
import type { FieldBoundary } from "@/domain";

export function readCoordinate(query: string): Coordinate | null {
  const text = query.trim();
  const values = text.includes(";")
    ? text.split(";").map((value) => value.trim().replace(",", "."))
    : text.split(/\s*,\s*|\s+/);
  if (
    values.length !== 2 ||
    values.some((value) => !/^[+-]?\d+(?:\.\d+)?$/.test(value))
  )
    return null;
  const [latitude, longitude] = values.map(Number);
  return Math.abs(latitude) <= 85.051129 && Math.abs(longitude) <= 180
    ? [longitude, latitude]
    : null;
}

export function distanceMeters(points: readonly Coordinate[]) {
  const radians = Math.PI / 180;
  return points.slice(1).reduce((total, [longitude, latitude], index) => {
    const [beforeLongitude, beforeLatitude] = points[index];
    const dx = (longitude - beforeLongitude) * radians;
    const dy = (latitude - beforeLatitude) * radians;
    const span =
      Math.sin(dy / 2) ** 2 +
      Math.cos(latitude * radians) *
        Math.cos(beforeLatitude * radians) *
        Math.sin(dx / 2) ** 2;
    return total + 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(span)));
  }, 0);
}

export function polygonFromVertices(
  vertices: readonly Coordinate[],
): Extract<FieldBoundary, { type: "Polygon" }> | null {
  if (
    new Set(vertices.map(([longitude, latitude]) => `${longitude},${latitude}`))
      .size < 3
  )
    return null;
  const first = vertices[0];
  const last = vertices.at(-1);
  const ring =
    last?.[0] === first[0] && last[1] === first[1]
      ? [...vertices]
      : [...vertices, first];
  return { type: "Polygon", coordinates: [ring] };
}
