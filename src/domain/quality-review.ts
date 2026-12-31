import { z } from "zod";
import { nextQualityDecisions } from "./permissions";
import { WorkspaceError } from "./rules";
import {
  qualityDecisions,
  type Measurement,
  type QualityReview,
  type QualityReviewInput,
  type Role,
  type Sample,
  type SampleStatus,
  type Scope,
} from "./types";

const decisionSchema = z
  .object({
    decision: z.enum(qualityDecisions),
    reviewer: z.string().trim().min(2, "Укажите имя проверяющего.").max(120),
    reason: z.string().trim().max(2000).optional(),
  })
  .refine(
    ({ decision, reason }) =>
      decision === "checked" ||
      decision === "approved" ||
      (reason?.length ?? 0) >= 3,
    {
      message: "Укажите причину решения.",
      path: ["reason"],
    },
  );

const statusByDecision: Record<QualityReviewInput["decision"], SampleStatus> = {
  checked: "quality-review",
  approved: "approved",
  returned: "in-analysis",
  rejected: "rejected",
  "revision-requested": "in-analysis",
};

export function sameMeasurementRevision(
  current: readonly Measurement[],
  snapshot: readonly Measurement[],
): boolean {
  if (current.length !== snapshot.length) return false;
  const revisions = new Map(
    snapshot.map((measurement) => [measurement.id, measurement.revision ?? 0]),
  );
  return current.every(
    (measurement) =>
      revisions.get(measurement.id) === (measurement.revision ?? 0),
  );
}

function isIndependent(
  scope: Scope,
  role: Role | undefined,
  id: string | undefined,
): boolean {
  if (scope.actorId && id) return scope.actorId !== id;
  // Agronomists have no measurement write access. Legacy rows lack operator provenance.
  return role ? scope.role !== role : scope.role === "agronomist";
}

export function canApproveMeasurements(
  scope: Scope,
  measurements: readonly Measurement[],
): boolean {
  return (
    nextQualityDecisions(scope.role, "quality-review").includes("approved") &&
    measurements.length > 0 &&
    measurements.every(
      (measurement) =>
        isIndependent(
          scope,
          measurement.operatorRole,
          measurement.operatorId,
        ) &&
        (!measurement.lastEditorRole ||
          isIndependent(
            scope,
            measurement.lastEditorRole,
            measurement.lastEditorId,
          )),
    )
  );
}

export function evaluateQualityReview(
  scope: Scope,
  sample: Sample,
  input: QualityReviewInput,
  measurements: readonly Measurement[],
  latestReview: QualityReview | undefined,
): { input: QualityReviewInput; status: SampleStatus } {
  const result = decisionSchema.safeParse(input);
  if (!result.success) {
    throw new WorkspaceError(
      "invalid",
      result.error.issues[0]?.message ?? "Проверьте решение контроля качества.",
    );
  }
  const decision = result.data.decision;
  if (
    sample.archivedAt ||
    !nextQualityDecisions(scope.role, sample.status).includes(decision)
  ) {
    throw new WorkspaceError(
      "forbidden",
      "Решение недоступно для текущего статуса образца или роли.",
    );
  }
  if (
    (decision === "checked" || decision === "approved") &&
    measurements.length === 0
  ) {
    throw new WorkspaceError(
      "invalid",
      "Добавьте измерения образца перед проверкой.",
    );
  }
  if (decision === "approved") {
    if (
      latestReview?.decision !== "checked" ||
      !sameMeasurementRevision(measurements, latestReview.measurements)
    ) {
      throw new WorkspaceError(
        "conflict",
        "Зафиксируйте проверку текущей версии измерений перед утверждением.",
      );
    }
    if (!canApproveMeasurements(scope, measurements)) {
      throw new WorkspaceError(
        "forbidden",
        "Утверждение должен выполнить проверяющий, который не вводил и не изменял эти измерения.",
      );
    }
  }
  if (
    decision === "revision-requested" &&
    latestReview?.decision !== "approved"
  ) {
    throw new WorkspaceError(
      "conflict",
      "История утверждения образца отсутствует.",
    );
  }
  return {
    input: { ...result.data, reason: result.data.reason || undefined },
    status: statusByDecision[decision],
  };
}
