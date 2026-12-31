export interface FertilizerScenario {
  areaHa: number;
  rateKgHa: number;
  pricePerKg: number;
  applicationPerHa: number;
  nitrogen: number;
  phosphate: number;
  potash: number;
}

export function calculateFertilizerCosts(input: FertilizerScenario) {
  const {
    areaHa,
    rateKgHa,
    pricePerKg,
    applicationPerHa,
    nitrogen,
    phosphate,
    potash,
  } = input;
  if (
    areaHa <= 0 ||
    Object.values(input).some((value) => !Number.isFinite(value) || value < 0)
  )
    return null;
  if (nitrogen + phosphate + potash > 100) return null;
  const massKg = areaHa * rateKgHa;
  const productCost = massKg * pricePerKg;
  const applicationCost = areaHa * applicationPerHa;
  const totalCost = productCost + applicationCost;
  const result = {
    massKg,
    productCost,
    applicationCost,
    totalCost,
    costPerHa: totalCost / areaHa,
    nitrogenKg: massKg * (nitrogen / 100),
    phosphateKg: massKg * (phosphate / 100),
    potashKg: massKg * (potash / 100),
  };
  return Object.values(result).every(Number.isFinite) ? result : null;
}

export function budgetDifference(base: number, candidate: number) {
  return Math.round(base * 100) / 100 - Math.round(candidate * 100) / 100;
}
