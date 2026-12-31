import type { MeasurementInput } from "../domain";
import chuyBoundaries from "./chuy-fields.geojson.json";

export const competitionDemo = {
  organizationId: "org-chuy",
  customerId: "customer-1",
  fieldId: "field-1",
  sampleId: "sample-demo-competition",
  code: "DEMO-CHUY-NPK",
} as const;

export const competitionFieldGeometry = chuyBoundaries.features.find(
  ({ id }) => id === competitionDemo.fieldId,
)!;

export function competitionReadings(measuredAt: string): MeasurementInput[] {
  return [
    {
      analyte: "Азот (N)",
      value: 27,
      unit: "мг/кг",
      method: "Учебный набор DEMO",
    },
    {
      analyte: "Фосфор (P)",
      value: 20,
      unit: "мг/кг",
      method: "Учебный набор DEMO",
    },
    {
      analyte: "Калий (K)",
      value: 135,
      unit: "мг/кг",
      method: "Учебный набор DEMO",
    },
    {
      analyte: "pH",
      value: 6.8,
      unit: "pH",
      method: "Потенциометрия · пример DEMO",
    },
  ].map((reading) => ({ ...reading, measuredAt }));
}
