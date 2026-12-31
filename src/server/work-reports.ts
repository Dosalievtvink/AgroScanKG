import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { canReadFieldReports, sampleTypes } from "@/domain";
import { workLabRole } from "./work-laboratory";

export const workReportLocation = z.object({
  customer: z.string(),
  farm: z.string(),
  field: z.string(),
  fieldCode: z.string(),
});

export const reportContext = workReportLocation.extend({
  code: z.string(),
  material: z.enum(sampleTypes),
  collectedAt: z.iso.datetime(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
});

const measurementSnapshot = z.object({
  id: z.uuid(),
  analyte: z.string(),
  value: z.string(),
  unit: z.string(),
  qualifier: z.enum(["equals", "less-than", "greater-than"]),
  method: z.string(),
  measured_at: z.iso.datetime(),
  notes: z.string().nullable(),
  replicate_number: z.number().int().positive().nullish(),
  instrument_code: z.string().nullish(),
  instrument_name: z.string().nullish(),
  method_reference: z.string().nullish(),
});

export type WorkReportContext = z.infer<typeof reportContext>;
export const workReportMeasurements = measurementSnapshot.array().nonempty();
export type WorkReportMeasurement = z.infer<typeof measurementSnapshot>;
type ReportSummary = {
  id: string;
  version: number;
  created_at: Date;
  context: WorkReportContext;
  current: boolean;
};
type ReportDocument = ReportSummary & {
  sample_id: string;
  creator_name: string;
  conclusion: string;
  limitations: string;
  reviewer: string;
  approved_at: Date;
  measurement_snapshot: unknown;
};

export async function workReportRole(
  db: PoolClient,
  organization: string,
  user: string,
) {
  const role = await workLabRole(db, organization, user);
  return role && canReadFieldReports(role) ? role : null;
}

const currentVersion = `(
  s.status = 'approved'
  AND r.approval_id = (SELECT q.id FROM agroscan.quality_decisions q
    WHERE q.organization_id=r.organization_id AND q.sample_id=r.sample_id
    ORDER BY q.created_at DESC,q.id DESC LIMIT 1)
  AND r.version = (SELECT max(v.version) FROM agroscan.laboratory_reports v
    WHERE v.organization_id=r.organization_id AND v.sample_id=r.sample_id)
) AS current`;

const reportSampleJoin = `FROM agroscan.laboratory_reports r
  JOIN agroscan.samples s ON s.organization_id=r.organization_id AND s.id=r.sample_id`;

export async function listWorkReports(
  db: PoolClient,
  organization: string,
  offset: number,
  limit: number,
) {
  const { rows } = await db.query<ReportSummary>(
    `SELECT r.id,r.version,r.created_at,r.context,${currentVersion}
     ${reportSampleJoin} WHERE r.organization_id=$1
     ORDER BY r.created_at DESC,r.id DESC LIMIT $2 OFFSET $3`,
    [organization, limit, offset],
  );
  return rows.map((row) => ({
    ...row,
    context: reportContext.parse(row.context),
  }));
}

export async function getWorkReport(
  db: PoolClient,
  organization: string,
  id: string,
) {
  const {
    rows: [row],
  } = await db.query<ReportDocument>(
    `SELECT r.id,r.sample_id,r.version,r.created_at,r.context,r.creator_name,r.conclusion,r.limitations,
       q.actor_name AS reviewer,q.created_at AS approved_at,q.measurement_snapshot,${currentVersion}
     ${reportSampleJoin}
     JOIN agroscan.quality_decisions q
       ON q.organization_id=r.organization_id AND q.sample_id=r.sample_id AND q.id=r.approval_id
     WHERE r.organization_id=$1 AND r.id=$2 AND q.decision='approve'`,
    [organization, id],
  );
  if (!row) return null;
  return {
    ...row,
    context: reportContext.parse(row.context),
    measurements: workReportMeasurements.parse(row.measurement_snapshot),
  };
}

export function workReportNumber(code: string, version: number) {
  return `LAB-${code}-v${version}`;
}
