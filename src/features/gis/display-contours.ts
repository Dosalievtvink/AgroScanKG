import originals from "@/repositories/chuy-fields.geojson.json";
import type { FarmFeatures } from "./geometry";

// Corner indices in the FTW raster contours. Only the display copy uses these
// straight edges. Never apply them to edited boundaries or exported geometry.
const corners: Record<string, number[]> = {
  "field-1": [18, 63, 88, 98, 103, 118, 123, 126, 133],
  "field-2": [0, 13, 42, 47, 69, 101, 109, 110],
  "field-3": [2, 15, 19, 28, 40, 43],
  "field-4": [0, 25, 38, 53, 66, 73, 79],
  "field-5": [0, 5, 27, 32, 45],
  "field-6": [0, 6, 7, 15, 26, 33],
  "field-7": [2, 9, 12, 22, 27, 70, 111],
  "field-8": [0, 14, 24, 26, 33, 44, 57, 61],
  "field-9": [26, 29, 49, 52, 82, 93],
};

export function displayContours(data: FarmFeatures): FarmFeatures {
  return {
    ...data,
    features: data.features.map((feature) => {
      const { geometry, properties } = feature;
      if (properties.kind !== "field" || geometry.type !== "Polygon")
        return feature;
      const original = originals.features.find((f) => f.id === properties.id);
      const indices = corners[properties.id];
      if (
        !original ||
        !indices ||
        JSON.stringify(geometry.coordinates) !==
          JSON.stringify(original.geometry.coordinates)
      )
        return feature;
      const ring = indices.map((i) => geometry.coordinates[0][i]);
      ring.push(ring[0]);
      return {
        ...feature,
        geometry: {
          ...geometry,
          coordinates: [ring, ...geometry.coordinates.slice(1)],
        },
      };
    }),
  };
}
