import { describe, expect, it } from "vitest";
import type { ApprovedSampleResult, Measurement, Sample } from "@/domain";
import { seedWorkspace } from "@/repositories/seed";
import {
  createApprovedPoints,
  emptyMeasurementFilters,
  filterApprovedPoints,
  measurementFilterOptions,
} from "./approved-points";
import { createFarmFeatures } from "./geometry";

function pointFixture() {
  const { fields, samples } = seedWorkspace();
  const sample: Sample = { ...samples[0], status: "approved" };
  const field = fields.find(({ id }) => id === sample.fieldId)!;
  const first: Measurement = {
    id: "measure-1",
    organizationId: sample.organizationId,
    sampleId: sample.id,
    createdAt: sample.createdAt,
    updatedAt: sample.updatedAt,
    measuredAt: sample.sampledAt,
    analyte: "P",
    value: 4.25,
    unit: "mg/kg",
    method: "Olsen",
    qualifier: "less-than",
  };
  const result: ApprovedSampleResult = {
    sample,
    review: {
      id: "review-1",
      createdAt: sample.updatedAt,
      reviewer: "Agronomist",
      reviewerRole: "agronomist",
    },
    measurements: [
      first,
      { ...first, id: "measure-2", unit: "g/kg" },
      { ...first, id: "measure-3", method: "Mehlich" },
      { ...first, id: "measure-4", qualifier: undefined },
      { ...first, id: "measure-5", analyte: "K" },
    ],
  };
  const map = createFarmFeatures([field], [sample]);
  return { field, sample, result, map };
}

describe("approved GIS points", () => {
  it("plots one point per sample and leaves the original export geometry intact", () => {
    const { sample, result, map } = pointFixture();
    const [point] = createApprovedPoints([result], map, [sample]);
    expect(point.measurements).toHaveLength(5);
    expect(point.feature).toMatchObject({
      geometry: {
        type: "Point",
        coordinates: [sample.longitude, sample.latitude],
      },
      properties: { kind: "approved-sample", id: sample.id },
    });
    expect(map.features.map(({ properties }) => properties.kind)).toEqual([
      "field",
      "sample",
    ]);
  });

  it("filters each measurement by the exact analyte, unit, method and qualifier", () => {
    const { sample, result, map } = pointFixture();
    const points = createApprovedPoints([result], map, [sample]);
    const filters = {
      analyte: "P",
      unit: "mg/kg",
      method: "Olsen",
      qualifier: "less-than",
    };
    expect(
      filterApprovedPoints(points, filters)[0].measurements.map(({ id }) => id),
    ).toEqual(["measure-1"]);
    expect(
      filterApprovedPoints(points, { ...filters, method: "olsen" }),
    ).toEqual([]);
    expect(
      filterApprovedPoints(points, { ...filters, qualifier: "equals" })[0]
        .measurements[0].id,
    ).toBe("measure-4");
    expect(measurementFilterOptions(points, "en-GB")).toEqual({
      analyte: ["K", "P"],
      unit: ["g/kg", "mg/kg"],
      method: ["Mehlich", "Olsen"],
      qualifier: ["equals", "less-than"],
    });
    expect(
      filterApprovedPoints(points, emptyMeasurementFilters)[0].measurements,
    ).toHaveLength(5);
  });

  it("drops stale approval snapshots and unplottable or inaccessible samples", () => {
    const { field, sample, result, map } = pointFixture();
    expect(
      createApprovedPoints([result], map, [
        { ...sample, status: "in-analysis" },
      ]),
    ).toEqual([]);
    expect(createApprovedPoints([result], map, [])).toEqual([]);
    expect(
      createApprovedPoints([result], map, [
        { ...sample, organizationId: "org-osh" },
      ]),
    ).toEqual([]);
    const noCoords = { ...sample, latitude: undefined };
    expect(
      createApprovedPoints([result], createFarmFeatures([field], [noCoords]), [
        noCoords,
      ]),
    ).toEqual([]);
    expect(
      createApprovedPoints(
        [result],
        createFarmFeatures([{ ...field, status: "archived" }], [sample]),
        [sample],
      ),
    ).toEqual([]);
  });
});
