import { describe, expect, it } from "vitest";
import { calculateFertilizerCosts } from "./costs";

const input = {
  areaHa: 12.5,
  rateKgHa: 100,
  pricePerKg: 40,
  applicationPerHa: 900,
  nitrogen: 10,
  phosphate: 20,
  potash: 10,
};

describe("fertilizer cost arithmetic", () => {
  it("calculates exact mass, nutrient mass, labour and budget", () => {
    expect(calculateFertilizerCosts(input)).toEqual({
      massKg: 1250,
      productCost: 50000,
      applicationCost: 11250,
      totalCost: 61250,
      costPerHa: 4900,
      nitrogenKg: 125,
      phosphateKg: 250,
      potashKg: 125,
    });
  });

  it("handles zero rate and maintains application cost", () => {
    expect(calculateFertilizerCosts({ ...input, rateKgHa: 0 })?.totalCost).toBe(
      11250,
    );
  });

  it("rejects invalid scenarios rather than reporting invalid figures", () => {
    expect(calculateFertilizerCosts({ ...input, areaHa: 0 })).toBeNull();
    expect(calculateFertilizerCosts({ ...input, nitrogen: 90 })).toBeNull();
    expect(calculateFertilizerCosts({ ...input, pricePerKg: -1 })).toBeNull();
    expect(
      calculateFertilizerCosts({ ...input, areaHa: Number.POSITIVE_INFINITY }),
    ).toBeNull();
  });
});
