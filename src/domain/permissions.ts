import {
  entityKinds,
  type EntityKind,
  type QualityDecision,
  type Role,
  type SampleStatus,
} from "./types";

export type EntityAction = "read" | "create" | "update" | "remove";

interface RolePermissions {
  read: readonly EntityKind[];
  write: readonly EntityKind[];
  remove?: readonly EntityKind[];
}

const permissions: Record<Role, RolePermissions> = {
  "super-admin": { read: entityKinds, write: entityKinds, remove: entityKinds },
  "organization-admin": {
    read: entityKinds,
    write: entityKinds,
    remove: entityKinds,
  },
  agronomist: { read: ["farms", "fields", "samples"], write: ["fields"] },
  "laboratory-specialist": {
    read: ["farms", "fields", "samples"],
    write: ["samples"],
  },
  "field-specialist": {
    read: ["farms", "fields", "samples"],
    write: ["fields", "samples"],
  },
  farmer: { read: ["farms", "fields", "orders", "samples"], write: [] },
  accountant: {
    read: ["customers", "farms", "fields", "orders"],
    write: ["orders"],
  },
  viewer: { read: entityKinds, write: [] },
};

export function can(
  role: Role,
  kind: EntityKind,
  action: EntityAction,
): boolean {
  const allowed = permissions[role];
  return (
    (action === "read"
      ? allowed.read
      : action === "remove"
        ? allowed.remove
        : allowed.write
    )?.includes(kind) ?? false
  );
}

const laboratoryWriters: readonly Role[] = [
  "super-admin",
  "organization-admin",
  "laboratory-specialist",
];
const laboratoryReaders: readonly Role[] = [
  ...laboratoryWriters,
  "agronomist",
  "viewer",
];
const writableStages: readonly SampleStatus[] = [
  "received",
  "in-preparation",
  "in-analysis",
  "quality-review",
];
const publishedStages: readonly SampleStatus[] = [
  "approved",
  "report-generated",
  "delivered",
];

export function canReadMeasurements(role: Role, status: SampleStatus): boolean {
  return (
    laboratoryReaders.includes(role) ||
    (role === "farmer" && publishedStages.includes(status))
  );
}

export function isApprovedSampleStatus(status: SampleStatus): boolean {
  return publishedStages.includes(status);
}

export function canReadApprovedResults(role: Role): boolean {
  return canReadMeasurements(role, "approved");
}

export function canWriteMeasurements(
  role: Role,
  status: SampleStatus,
): boolean {
  return laboratoryWriters.includes(role) && writableStages.includes(status);
}

export function canImportMeasurements(role: Role): boolean {
  return laboratoryWriters.includes(role);
}

const approvers: readonly Role[] = [
  "super-admin",
  "organization-admin",
  "agronomist",
];
const reviewers: readonly Role[] = [...approvers, "laboratory-specialist"];

export function canManageLabMethods(role: Role): boolean {
  return approvers.includes(role);
}

export function canReadFieldReports(role: Role): boolean {
  return canReadApprovedResults(role);
}

export function canCreateFieldReports(role: Role): boolean {
  return approvers.includes(role);
}

export function canReadQualityReviews(role: Role): boolean {
  return reviewers.includes(role) || role === "viewer";
}

export function nextQualityDecisions(
  role: Role,
  status: SampleStatus,
): readonly QualityDecision[] {
  if (
    (status === "approved" || status === "report-generated") &&
    approvers.includes(role)
  )
    return ["revision-requested"];
  if (status !== "quality-review" || !reviewers.includes(role)) return [];
  return approvers.includes(role)
    ? ["checked", "approved", "returned", "rejected"]
    : ["checked", "returned", "rejected"];
}
