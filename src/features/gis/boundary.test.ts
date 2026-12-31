import { expect, test } from "vitest";
import { parseFieldGeoJson } from "./boundary";

const geometry = {
  type: "Polygon",
  coordinates: [
    [
      [74, 42],
      [74.01, 42],
      [74, 42.01],
      [74, 42],
    ],
  ],
};

test("accepts a GeoJSON geometry, feature, or single-feature collection", () => {
  const feature = { type: "Feature", properties: {}, geometry };
  expect(parseFieldGeoJson(JSON.stringify(geometry))).toEqual(geometry);
  expect(parseFieldGeoJson(JSON.stringify(feature))).toEqual(geometry);
  expect(
    parseFieldGeoJson(
      JSON.stringify({ type: "FeatureCollection", features: [feature] }),
    ),
  ).toEqual(geometry);
  expect(() =>
    parseFieldGeoJson(
      JSON.stringify({
        type: "FeatureCollection",
        features: [feature, feature],
      }),
    ),
  ).toThrow();
});

test("rejects unclosed, zero-area, out-of-range and oversized input", () => {
  for (const coordinates of [
    [
      [
        [74, 42],
        [74.01, 42],
        [74, 42.01],
        [74, 42.03],
      ],
    ],
    [
      [
        [74, 42],
        [74.01, 42],
        [74.02, 42],
        [74, 42],
      ],
    ],
    [
      [
        [74, 42],
        [182, 42],
        [74, 42.01],
        [74, 42],
      ],
    ],
  ]) {
    expect(() =>
      parseFieldGeoJson(JSON.stringify({ type: "Polygon", coordinates })),
    ).toThrow();
  }
  expect(() => parseFieldGeoJson(" ".repeat(250_001))).toThrow();
});
