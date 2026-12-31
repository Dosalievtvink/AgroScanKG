import {
  canReadQualityReviews,
  canWriteMeasurements,
  nextQualityDecisions,
} from "./permissions";
import type { Role } from "./types";

export const workSampleStatuses = [
  "registered",
  "received",
  "quality-review",
  "approved",
  "rejected",
] as const;
export type WorkSampleStatus = (typeof workSampleStatuses)[number];
export const workDecisions = [
  "submit",
  "check",
  "approve",
  "return",
  "reject",
  "reopen",
] as const;
export type WorkDecision = (typeof workDecisions)[number];
export const workStatusLabel: Record<WorkSampleStatus, string> = {
  registered: "Ожидает приёмки",
  received: "Принята",
  "quality-review": "На проверке",
  approved: "Утверждена",
  rejected: "Отклонена",
};
export const workDecisionLabel: Record<WorkDecision, string> = {
  submit: "Передать на проверку",
  check: "Отметить проверку",
  approve: "Утвердить результаты",
  return: "Вернуть в лабораторию",
  reject: "Отклонить пробу",
  reopen: "Открыть исправление",
};
export const workDecisionPast: Record<WorkDecision, string> = {
  submit: "Передана на проверку",
  check: "Проверена",
  approve: "Утверждена",
  return: "Возвращена в лабораторию",
  reject: "Отклонена",
  reopen: "Открыто исправление",
};
export const workStatusAfterDecision: Record<WorkDecision, WorkSampleStatus> = {
  submit: "quality-review",
  check: "quality-review",
  approve: "approved",
  return: "received",
  reject: "rejected",
  reopen: "received",
};

export function workDecisionNeedsReason(decision: WorkDecision) {
  return (
    decision === "return" || decision === "reject" || decision === "reopen"
  );
}

export function workQualityChoices(
  role: Role,
  status: WorkSampleStatus,
  checked = false,
): readonly WorkDecision[] {
  if (status === "received" && canWriteMeasurements(role, "received"))
    return ["submit"];
  const choices = nextQualityDecisions(role, status);
  if (status === "quality-review" && choices.includes("checked")) {
    const check: WorkDecision[] = checked ? [] : ["check"];
    return choices.includes("approved")
      ? [...check, "approve", "return", "reject"]
      : check;
  }
  if (status === "approved" && choices.includes("revision-requested"))
    return ["reopen"];
  return [];
}

export function isIndependentWorkReviewer(
  actor: string,
  submittedBy: string | null,
  recordedBy: readonly (string | null)[],
) {
  return (
    !!submittedBy &&
    actor !== submittedBy &&
    recordedBy.length > 0 &&
    recordedBy.every((operator) => !!operator && operator !== actor)
  );
}

export function canIssueWorkInvite(role: Role) {
  return role === "organization-admin" || role === "super-admin";
}

export const workControlKinds = ["blank", "reference", "duplicate"] as const;
export type WorkControlKind = (typeof workControlKinds)[number];
export const workControlLabel: Record<WorkControlKind, string> = {
  blank: "Холостая проба",
  reference: "Стандартный образец",
  duplicate: "Контрольный дубликат",
};

export const workInstrumentEvents = ["calibration", "maintenance"] as const;
export type WorkInstrumentEvent = (typeof workInstrumentEvents)[number];
export const workInstrumentEventLabel: Record<WorkInstrumentEvent, string> = {
  calibration: "Калибровка",
  maintenance: "Обслуживание",
};

export function canWriteWorkQualityLog(role: Role) {
  return role !== "viewer" && canReadQualityReviews(role);
}

export function workDeviationStage(status: WorkSampleStatus) {
  return status === "received" || status === "quality-review";
}
