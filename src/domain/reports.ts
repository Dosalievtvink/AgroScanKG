import { z } from "zod";
import { isApprovedSampleStatus } from "./permissions";
import { WorkspaceError } from "./rules";
import type {
  ApprovedSampleResult,
  FieldReportInput,
  QualityReview,
  Sample,
} from "./types";

const reportSchema = z.object({
  title: z
    .string()
    .trim()
    .max(160, "Название отчёта должно быть не длиннее 160 символов.")
    .optional(),
  notes: z
    .string()
    .trim()
    .max(4000, "Заключение должно быть не длиннее 4000 символов.")
    .optional(),
  limitations: z
    .string()
    .trim()
    .max(2000, "Ограничения должны быть не длиннее 2000 символов.")
    .optional(),
});

export function validateFieldReport(input: FieldReportInput): FieldReportInput {
  const result = reportSchema.safeParse(input);
  if (!result.success) {
    throw new WorkspaceError(
      "invalid",
      result.error.issues[0]?.message ?? "Проверьте данные отчёта.",
    );
  }
  return result.data;
}

export function approvedResult(
  sample: Sample,
  latest: QualityReview | undefined,
): ApprovedSampleResult | undefined {
  if (
    sample.archivedAt ||
    !isApprovedSampleStatus(sample.status) ||
    latest?.decision !== "approved" ||
    latest.sampleId !== sample.id ||
    latest.organizationId !== sample.organizationId
  )
    return;
  const measurements = latest.measurements.filter(
    (measurement) =>
      !measurement.archivedAt &&
      measurement.sampleId === sample.id &&
      measurement.organizationId === sample.organizationId,
  );
  if (measurements.length === 0) return;
  return {
    sample,
    review: {
      id: latest.id,
      createdAt: latest.createdAt,
      reviewer: latest.reviewer,
      reviewerRole: latest.reviewerRole,
      reviewerId: latest.reviewerId,
    },
    measurements,
  };
}
