import type {
  ApprovedSampleResult,
  Measurement,
  MeasurementQualifier,
  Sample,
} from "@/domain";
import { isApprovedSampleStatus } from "@/domain/permissions";
import type { Feature, Point } from "geojson";
import type { FarmFeatures, MapProperties } from "./geometry";

export const measurementFilterKeys = [
  "analyte",
  "unit",
  "method",
  "qualifier",
] as const;
type MeasurementFilterKey = (typeof measurementFilterKeys)[number];
export type MeasurementFilters = Record<MeasurementFilterKey, string>;
export const emptyMeasurementFilters: MeasurementFilters = {
  analyte: "",
  unit: "",
  method: "",
  qualifier: "",
};

export interface ApprovedMapPoint extends ApprovedSampleResult {
  feature: Feature<Point, MapProperties>;
}

export type MapMeasurement = Pick<
  Measurement,
  "id" | "analyte" | "unit" | "method" | "value" | "qualifier" | "measuredAt"
>;
export type ApprovedDisplayPoint = {
  sample: Pick<Sample, "id" | "code" | "type">;
  review: Pick<ApprovedSampleResult["review"], "createdAt">;
  measurements: MapMeasurement[];
};

export function displayedQualifier(
  measurement: Pick<Measurement, "qualifier">,
): MeasurementQualifier {
  return measurement.qualifier ?? "equals";
}

export function createApprovedPoints(
  results: readonly ApprovedSampleResult[],
  baseFeatures: FarmFeatures,
  samples: readonly Sample[],
): ApprovedMapPoint[] {
  const publishedSamples = new Map(
    samples
      .filter(
        (sample) => !sample.archivedAt && isApprovedSampleStatus(sample.status),
      )
      .map((sample) => [sample.id, sample]),
  );
  const pointsBySample = new Map<string, Point>();
  for (const { geometry, properties } of baseFeatures.features) {
    if (properties.kind === "sample" && geometry.type === "Point") {
      pointsBySample.set(properties.id, geometry);
    }
  }

  return results.flatMap((result) => {
    const sample = publishedSamples.get(result.sample.id);
    const geometry = pointsBySample.get(result.sample.id);
    if (
      !sample ||
      !geometry ||
      sample.fieldId !== result.sample.fieldId ||
      sample.organizationId !== result.sample.organizationId ||
      !result.measurements.length
    ) {
      return [];
    }
    return [
      {
        ...result,
        sample,
        feature: {
          type: "Feature",
          geometry,
          properties: {
            kind: "approved-sample",
            id: sample.id,
            code: sample.code,
          },
        },
      },
    ];
  });
}

export function filterApprovedPoints<
  T extends { measurements: MapMeasurement[] },
>(points: readonly T[], filters: MeasurementFilters): T[] {
  return points.flatMap((point) => {
    const measurements = point.measurements.filter((measurement) =>
      measurementFilterKeys.every((key) => {
        const value =
          key === "qualifier"
            ? displayedQualifier(measurement)
            : measurement[key];
        return !filters[key] || filters[key] === value;
      }),
    );
    return measurements.length ? [{ ...point, measurements }] : [];
  });
}

export function measurementFilterOptions(
  points: readonly { measurements: MapMeasurement[] }[],
  locale: string,
): Record<MeasurementFilterKey, string[]> {
  const unique = {
    analyte: new Set<string>(),
    unit: new Set<string>(),
    method: new Set<string>(),
    qualifier: new Set<string>(),
  };
  for (const point of points) {
    for (const measurement of point.measurements) {
      for (const key of measurementFilterKeys) {
        unique[key].add(
          key === "qualifier"
            ? displayedQualifier(measurement)
            : measurement[key],
        );
      }
    }
  }
  const collator = new Intl.Collator(locale);
  return {
    analyte: [...unique.analyte].sort(collator.compare),
    unit: [...unique.unit].sort(collator.compare),
    method: [...unique.method].sort(collator.compare),
    qualifier: [...unique.qualifier].sort(collator.compare),
  };
}
