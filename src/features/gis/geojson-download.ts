import type { FarmFeatures } from "./geometry";

export function exportGeoJson(collection: FarmFeatures) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(collection, null, 2)], {
      type: "application/geo+json",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "agroscan-gis.geojson";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
