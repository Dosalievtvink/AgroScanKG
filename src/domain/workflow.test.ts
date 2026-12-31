import { describe, expect, it } from "vitest";
import {
  calculateOrderSubtotal,
  calculateOrderTotal,
  can,
  nextOrderStatuses,
  nextSampleStatuses,
} from ".";
import { entitySchemas } from "./validation";

describe("order totals", () => {
  it("calculates service totals and a flat discount in minor currency units", () => {
    const items = [
      { name: "Field visit", quantity: 1, unitPrice: 3500 },
      { name: "Sample analysis", quantity: 3, unitPrice: 1200.1 },
    ];
    expect(calculateOrderSubtotal(items)).toBe(7100.3);
    expect(calculateOrderTotal(items, 100.2)).toBe(7000.1);
  });
});

describe("workspace rules", () => {
  it("reflects read-only and limited roles", () => {
    expect(can("viewer", "samples", "update")).toBe(false);
    expect(can("laboratory-specialist", "orders", "read")).toBe(false);
    expect(can("accountant", "orders", "update")).toBe(true);
    expect(can("farmer", "fields", "create")).toBe(false);
  });

  it("blocks premature order delivery and sample approval", () => {
    expect(nextOrderStatuses("field-survey")).not.toContain("delivered");
    expect(nextOrderStatuses("ready")).toContain("delivered");
    expect(nextSampleStatuses("quality-review")).not.toContain("approved");
  });

  it("rejects incomplete coordinates and invalid calendar dates", () => {
    const field = {
      name: "Demo",
      code: "F-001",
      farmId: "demo-farm",
      areaHa: 20,
      region: "Chuy",
      crop: "Wheat",
      status: "new",
    };
    expect(
      entitySchemas.fields.safeParse({ ...field, latitude: 42 }).success,
    ).toBe(false);
    expect(
      entitySchemas.fields.safeParse({ ...field, sowingDate: "2026-02-30" })
        .success,
    ).toBe(false);
    expect(
      entitySchemas.fields.safeParse({
        ...field,
        latitude: 42,
        longitude: 74,
        sowingDate: "2026-02-20",
      }).success,
    ).toBe(true);
  });
});
