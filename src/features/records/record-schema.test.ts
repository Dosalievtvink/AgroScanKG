import { describe, expect, it } from "vitest";
import { seedWorkspace } from "@/repositories/seed";
import { buildChange, changedValues, initialValues } from "./record-schema";

describe("record forms", () => {
  it("derives the sample's owner and clears stale links when a farm changes", () => {
    const data = seedWorkspace();
    const farm = data.farms[0];
    const values = changedValues(
      { fieldId: "old-field", orderId: "old-order" },
      "farmId",
      farm.id,
      "samples",
      data,
    );
    expect(values).toMatchObject({
      farmId: farm.id,
      customerId: farm.customerId,
      fieldId: "",
      orderId: "",
    });
  });

  it("converts the sampling time in Bishkek to UTC", () => {
    const change = buildChange(
      "samples",
      { sampledAt: "2026-12-07T08:05", status: "registered", type: "soil" },
      [],
    );
    expect(change).toMatchObject({
      kind: "samples",
      input: { sampledAt: "2026-12-07T02:05:00.000Z" },
    });
  });

  it("does not round an existing sample timestamp on unrelated edits", () => {
    const sample = {
      ...seedWorkspace().samples[0],
      sampledAt: "2026-12-07T02:05:23.091Z",
    };
    const values = initialValues("samples", sample);
    const change = buildChange(
      "samples",
      { ...values, notes: "Updated" },
      [],
      sample,
    );
    expect(change).toMatchObject({
      input: { sampledAt: sample.sampledAt, customerId: sample.customerId },
    });
  });

  it("keeps existing field geometry when an operator edits the record", () => {
    const field = seedWorkspace().fields.find((entry) => entry.boundary);
    expect(field).toBeDefined();
    if (!field) throw new Error("The test needs a seed field with a boundary.");
    const values = initialValues("fields", field);
    const change = buildChange(
      "fields",
      { ...values, notes: "Updated" },
      [],
      field,
    );
    expect(change).toMatchObject({ input: { boundary: field.boundary } });
  });
});
