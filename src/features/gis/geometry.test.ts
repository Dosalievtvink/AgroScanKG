import { displayContours } from "./display-contours";
import { describe, expect, it } from "vitest";
import { seedWorkspace } from "@/repositories/seed";
import { createFarmFeatures, fieldAreaHa, geometryPositions } from "./geometry";
import {
  distanceMeters,
  polygonFromVertices,
  readCoordinate,
} from "./work-geometry";

describe("GIS geometry", () => {
  it("reads coordinates in both decimal formats and measures distances in metres", () => {
    expect(readCoordinate("42.86, 74.60")).toEqual([74.6, 42.86]);
    expect(readCoordinate("42,86; 74,60")).toEqual([74.6, 42.86]);
    expect(readCoordinate("90, 181")).toBeNull();
    expect(
      distanceMeters([
        [74.6, 42.86],
        [74.6, 42.87],
      ]),
    ).toBeCloseTo(1111.95, 1);
    expect(
      distanceMeters([
        [179.9, 0],
        [-179.9, 0],
      ]),
    ).toBeCloseTo(22239.02, 0);
  });

  it("closes a draft ring and ignores attempts with fewer than three distinct vertices", () => {
    expect(
      polygonFromVertices([
        [74, 42],
        [75, 42],
        [74, 42],
      ]),
    ).toBeNull();
    expect(
      polygonFromVertices([
        [74, 42],
        [75, 42],
        [75, 43],
      ]),
    ).toEqual({
      type: "Polygon",
      coordinates: [
        [
          [74, 42],
          [75, 42],
          [75, 43],
          [74, 42],
        ],
      ],
    });
  });
  it("exports coordinate order and keeps geometries linked to their records", () => {
    const { fields, samples } = seedWorkspace();
    const sample = samples.find(
      (record) => record.latitude && record.longitude,
    )!;
    const field = fields.find(({ id }) => id === sample.fieldId)!;
    const features = createFarmFeatures([field], [sample]).features;
    expect(
      features.find(({ properties }) => properties.kind === "sample")?.geometry,
    ).toEqual({
      type: "Point",
      coordinates: [sample.longitude, sample.latitude],
    });
    expect(
      features.find(({ properties }) => properties.kind === "field")?.geometry,
    ).toEqual(field.boundary);
    expect(fieldAreaHa(field)).toBeGreaterThan(0);
    expect(geometryPositions(field.boundary!)).toEqual(
      field.boundary?.coordinates.flat(),
    );
  });

  it("excludes archived fields, their sample points and invalid coordinates", () => {
    const { fields, samples } = seedWorkspace();
    const field = fields[0];
    const sample = samples.find(({ fieldId }) => fieldId === field.id)!;
    expect(
      createFarmFeatures([{ ...field, status: "archived" }], [sample]).features,
    ).toHaveLength(0);
    expect(
      createFarmFeatures([field], [{ ...sample, latitude: 98 }]).features,
    ).toHaveLength(1);
  });
});

it("straightens original display contours without moving samples outside or rewriting edits", () => {
  const { fields, samples } = seedWorkspace();
  const original = createFarmFeatures(fields, samples);
  const before = JSON.stringify(original);
  const display = displayContours(original);
  expect(JSON.stringify(original)).toBe(before);
  for (const feature of display.features) {
    if (feature.geometry.type !== "Polygon") continue;
    const ring = feature.geometry.coordinates[0];
    expect(ring.length).toBeLessThan(15);
    expect(ring.at(-1)).toEqual(ring[0]);
    for (const sample of samples.filter(
      (s) => s.fieldId === feature.properties.id && s.longitude != null,
    )) {
      const lng = sample.longitude!;
      const lat = sample.latitude!;
      const crossings = ring.slice(1).filter(([x, y], index) => {
        const [px, py] = ring[index];
        return (
          y > lat !== py > lat && lng < x + ((px - x) * (lat - y)) / (py - y)
        );
      });
      expect
        .soft(
          crossings.length % 2,
          feature.properties.id + " " + lng + " " + lat,
        )
        .toBe(1);
    }
  }
  const first = original.features[0];
  if (first.geometry.type !== "Polygon") throw Error("Expected polygon");
  first.geometry.coordinates[0][1][0] += 0.00001;
  expect(displayContours(original).features[0]).toBe(first);
});
