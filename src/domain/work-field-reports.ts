import { z } from "zod";

export const fieldReportSampleLimit = 30;
export const fieldReportKinds = ["summary", "passport"] as const;
export type FieldReportKind = (typeof fieldReportKinds)[number];

export const fieldReportKind = z.enum(fieldReportKinds);
export const fieldReportInput = z
  .object({
    kind: fieldReportKind.default("summary"),
    organization: z.uuid().transform((id) => id.toLowerCase()),
    field: z.uuid().transform((id) => id.toLowerCase()),
    sources: z
      .array(
        z.tuple([
          z.uuid().transform((id) => id.toLowerCase()),
          z.uuid().transform((id) => id.toLowerCase()),
        ]),
      )
      .max(fieldReportSampleLimit)
      .refine(
        (sources) =>
          new Set(sources.map(([sample]) => sample)).size === sources.length,
      ),
    conclusion: z.string().trim().max(4000),
    limitations: z.string().trim().max(2000),
  })
  .refine(
    ({ kind, sources }) =>
      kind === "passport" ? sources.length === 0 : sources.length >= 2,
    { path: ["sources"] },
  );
