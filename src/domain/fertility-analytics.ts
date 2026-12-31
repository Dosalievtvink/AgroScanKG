import { z } from "zod";
import { sampleTypes } from "./types";

export const fertilityGroups = ["field", "farm", "year", "season"] as const;
export type FertilityGroup = (typeof fertilityGroups)[number];

export const fertilitySeasonNames = {
  ru: ["Зима", "Весна", "Лето", "Осень"],
  ky: ["Кыш", "Жаз", "Жай", "Күз"],
  en: ["Winter", "Spring", "Summer", "Autumn"],
} as const;

export function fertilitySeasonLabel(
  key: string,
  language: keyof typeof fertilitySeasonNames,
) {
  const [year, season] = key.split("-");
  const name = fertilitySeasonNames[language][Number(season) - 1];
  return name ? `${year} · ${name}` : key;
}

const optionalId = z.union([z.literal(""), z.uuid()]).default("");
const optionalDate = z.union([z.literal(""), z.iso.date()]).default("");
const seriesSchema = z.tuple([
  z.enum(sampleTypes),
  z.string().min(1).max(120),
  z.string().min(1).max(40),
  z.string().min(1).max(200),
  z.string().max(250),
]);

export type FertilitySeries = {
  material: (typeof sampleTypes)[number];
  analyte: string;
  unit: string;
  method: string;
  reference: string;
};

export function encodeFertilitySeries({
  material,
  analyte,
  unit,
  method,
  reference,
}: FertilitySeries) {
  return JSON.stringify([material, analyte, unit, method, reference]);
}

export function decodeFertilitySeries(key: string): FertilitySeries | null {
  try {
    const parsed = seriesSchema.safeParse(JSON.parse(key));
    if (!parsed.success) return null;
    const [material, analyte, unit, method, reference] = parsed.data;
    return { material, analyte, unit, method, reference };
  } catch {
    return null;
  }
}

export const fertilityFilters = z
  .object({
    material: z.enum(sampleTypes).default("soil"),
    group: z.enum(fertilityGroups).default("field"),
    farm: optionalId,
    field: optionalId,
    from: optionalDate,
    to: optionalDate,
    series: z.string().max(4096).default(""),
    compareWith: z.string().max(4096).default(""),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ["to"],
    message: "Дата окончания должна быть позже даты начала.",
  });

export type FertilityFilters = z.infer<typeof fertilityFilters>;

export type FertilitySummary = {
  samples: number;
  sampled: number;
  measured: number;
  qualified: number;
  minimum: number | null;
  maximum: number | null;
  average: number | null;
  median: number | null;
};

export type FertilityComparison = FertilitySummary & {
  group_id: string;
  label: string;
};
export type FertilityBin = { lower: number; upper: number; samples: number };
export type FertilitySeason = {
  year: number;
  season: number;
  average: number | null;
  sampled: number;
};
export type FertilityPoint = { id: string; date: string; value: number };
export type FertilityProjection = {
  summary: FertilitySummary;
  comparisons: FertilityComparison[];
  histogram: FertilityBin[];
  seasons: FertilitySeason[];
  points: FertilityPoint[];
  groups: number;
};

export function missingSampleFraction(
  summary: Pick<FertilitySummary, "samples" | "sampled">,
) {
  return summary.samples
    ? (summary.samples - summary.sampled) / summary.samples
    : null;
}
