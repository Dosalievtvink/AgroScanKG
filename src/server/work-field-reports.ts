import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { fieldBoundarySchema } from "@/domain/validation";
import type { FieldReportKind } from "@/domain/work-field-reports";
import { currentWorkApproval } from "./work-approved-snapshots";
import {
  reportContext,
  workReportLocation,
  workReportMeasurements,
  type WorkReportContext,
} from "./work-reports";

const fieldReportListLimit = 100;
type Location = z.infer<typeof workReportLocation>;
const fieldReportContext = workReportLocation.extend({
  boundary: fieldBoundarySchema.nullish(),
  registeredArea: z.number().positive().nullish(),
  boundaryArea: z.number().nonnegative().nullish(),
  boundaryVersion: z.number().int().positive().nullish(),
});
type FieldReportContext = z.infer<typeof fieldReportContext>;
type FieldReportRow = {
  kind: FieldReportKind;
  id: string;
  field_id: string;
  version: number;
  created_at: Date;
  context: Location;
  current: boolean;
};
type FieldSample = {
  sample: string;
  approval: string;
  context: WorkReportContext;
};

const fieldLocation = `c.name AS customer,a.name AS farm,f.name AS field,f.code AS "fieldCode"`;
const fieldLocationJoin = `JOIN agroscan.farms a ON a.organization_id=f.organization_id AND a.id=f.farm_id
  JOIN agroscan.customers c ON c.organization_id=a.organization_id AND c.id=a.customer_id`;

const currentVersion = `(
  r.version = (SELECT max(v.version) FROM agroscan.field_reports v
    WHERE v.organization_id=r.organization_id AND v.field_id=r.field_id AND v.kind=r.kind)
  AND NOT EXISTS (
    SELECT 1 FROM agroscan.field_report_samples i
    JOIN agroscan.samples s ON s.organization_id=i.organization_id AND s.id=i.sample_id
    WHERE i.organization_id=r.organization_id AND i.report_id=r.id
      AND (s.status <> 'approved' OR i.approval_id IS DISTINCT FROM (
        SELECT q.id FROM agroscan.quality_decisions q WHERE q.organization_id=i.organization_id AND q.sample_id=i.sample_id
        ORDER BY q.created_at DESC,q.id DESC LIMIT 1
      ))
  )
) AS current`;

export function workFieldReportNumber(
  code: string,
  version: number,
  kind: FieldReportKind,
) {
  return `${kind === "passport" ? "PASS" : "FIELD"}-${code}-v${version}`;
}

export async function listFieldReports(
  db: PoolClient,
  organization: string,
  page: number,
  size: number,
) {
  const { rows } = await db.query<FieldReportRow>(
    `SELECT r.id,r.field_id,r.kind,r.version,r.created_at,r.context,${currentVersion}
     FROM agroscan.field_reports r WHERE r.organization_id=$1
     ORDER BY r.created_at DESC,r.id DESC LIMIT $2 OFFSET $3`,
    [organization, size + 1, (page - 1) * size],
  );
  return rows;
}

export async function workFieldReportChoices(
  db: PoolClient,
  organization: string,
  field: string | undefined,
  code: string,
  kind: FieldReportKind,
) {
  const { rows: fields } = await db.query<Location & { id: string }>(
    `SELECT f.id,${fieldLocation} FROM agroscan.fields f ${fieldLocationJoin}
     WHERE f.organization_id=$1 AND ($2='passport' OR EXISTS (
       SELECT 1 FROM agroscan.samples s ${currentWorkApproval}
       WHERE s.organization_id=f.organization_id AND s.field_id=f.id AND s.control_kind IS NULL
     )) ORDER BY a.name,f.name,f.code,f.id`,
    [organization, kind],
  );
  if (!field || kind === "passport")
    return { fields, samples: [], more: false };
  const { rows } = await db.query<{
    sample: string;
    approval: string;
    code: string;
    material: WorkReportContext["material"];
    collected_at: Date;
  }>(
    `SELECT s.id AS sample,q.id AS approval,s.code,s.material,s.collected_at
     FROM agroscan.samples s ${currentWorkApproval}
     WHERE s.organization_id=$1 AND s.field_id=$2 AND s.control_kind IS NULL
       AND strpos(lower(s.code),lower($3))>0
     ORDER BY s.collected_at DESC,s.id DESC LIMIT $4`,
    [organization, field, code, fieldReportListLimit + 1],
  );
  return {
    fields,
    samples: rows.slice(0, fieldReportListLimit),
    more: rows.length > fieldReportListLimit,
  };
}

export async function saveFieldReport(
  db: PoolClient,
  organization: string,
  field: string,
  input: {
    kind: FieldReportKind;
    sources: [string, string][];
    conclusion: string;
    limitations: string;
    user: { id: string; name: string };
  },
) {
  const {
    rows: [fieldData],
  } = await db.query<FieldReportContext>(
    `SELECT ${fieldLocation},ST_AsGeoJSON(f.boundary,15)::jsonb AS boundary,
       f.area_ha::float8 AS "registeredArea",ST_Area(f.boundary::geography)/10000 AS "boundaryArea",
       NULLIF(f.boundary_version,0) AS "boundaryVersion" FROM agroscan.fields f ${fieldLocationJoin}
     WHERE f.organization_id=$1 AND f.id=$2 FOR NO KEY UPDATE OF f`,
    [organization, field],
  );
  if (!fieldData)
    return { error: "Поле не найдено в вашей организации." } as const;

  const expected = new Map(input.sources);
  const samples = [...expected.keys()];
  if (samples.length)
    await db.query(
      `SELECT id FROM agroscan.samples WHERE organization_id=$1 AND field_id=$2 AND id=ANY($3::uuid[])
     ORDER BY id FOR UPDATE`,
      [organization, field, samples],
    );
  const { rows } = await db.query<
    Omit<WorkReportContext, keyof Location | "collectedAt"> & {
      collected_at: Date;
      sample: string;
      approval: string;
    }
  >(
    `SELECT s.id AS sample,q.id AS approval,s.code,s.material,s.collected_at,
       ST_Y(s.location) AS latitude,ST_X(s.location) AS longitude
     FROM agroscan.samples s ${currentWorkApproval}
     WHERE s.organization_id=$1 AND s.field_id=$2 AND s.id=ANY($3::uuid[]) AND s.control_kind IS NULL
     ORDER BY s.id`,
    [organization, field, samples],
  );
  if (
    rows.length !== input.sources.length ||
    rows.some((row) => expected.get(row.sample) !== row.approval)
  )
    return {
      error:
        "Состав или утверждение проб изменились. Обновите список и выберите пробы заново.",
    } as const;

  const location = workReportLocation.parse(fieldData);
  const context = JSON.stringify(
    input.kind === "passport"
      ? fieldData
      : { ...location, boundary: fieldData.boundary },
  );
  const sources = rows.map(
    ({ sample, approval, collected_at, ...row }): FieldSample => ({
      sample,
      approval,
      context: { ...location, ...row, collectedAt: collected_at.toISOString() },
    }),
  );
  const { conclusion, limitations, user } = input;
  const members = JSON.stringify(sources);
  const {
    rows: [prior],
  } = await db.query<{ version: number; id: string; same: boolean }>(
    `SELECT r.id,r.version,(r.conclusion=$3 AND r.limitations=$4 AND r.context=$6::jsonb AND $5::jsonb = COALESCE((
      SELECT jsonb_agg(jsonb_build_object('sample',i.sample_id,'approval',i.approval_id,'context',i.context) ORDER BY i.sample_id)
      FROM agroscan.field_report_samples i WHERE i.organization_id=r.organization_id AND i.report_id=r.id
    ),'[]'::jsonb)) AS same FROM agroscan.field_reports r WHERE r.organization_id=$1 AND r.field_id=$2 AND r.kind=$7
    ORDER BY r.version DESC LIMIT 1`,
    [
      organization,
      field,
      conclusion,
      limitations,
      members,
      context,
      input.kind,
    ],
  );
  if (prior?.same) return { id: prior.id } as const;

  const id = randomUUID();
  await db.query(
    `INSERT INTO agroscan.field_reports (organization_id,id,field_id,version,context,conclusion,limitations,created_by,creator_name,kind)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10)`,
    [
      organization,
      id,
      field,
      (prior?.version ?? 0) + 1,
      context,
      conclusion,
      limitations,
      user.id,
      user.name,
      input.kind,
    ],
  );
  if (sources.length)
    await db.query(
      `INSERT INTO agroscan.field_report_samples (organization_id,report_id,sample_id,approval_id,context)
     SELECT $1,$2,v.sample,v.approval,v.context FROM jsonb_to_recordset($3::jsonb) AS v(sample uuid,approval uuid,context jsonb)`,
      [organization, id, members],
    );
  return { id } as const;
}

export async function getWorkFieldReport(
  db: PoolClient,
  organization: string,
  id: string,
) {
  const {
    rows: [document],
  } = await db.query<
    FieldReportRow & {
      creator_name: string;
      conclusion: string;
      limitations: string;
    }
  >(
    `SELECT r.id,r.field_id,r.kind,r.version,r.created_at,r.context,r.creator_name,r.conclusion,r.limitations,${currentVersion}
     FROM agroscan.field_reports r WHERE r.organization_id=$1 AND r.id=$2`,
    [organization, id],
  );
  if (!document) return null;
  const { rows } = await db.query<{
    id: string;
    context: unknown;
    measurement_snapshot: unknown;
    reviewer: string;
    approved_at: Date;
  }>(
    `SELECT i.sample_id AS id,i.context,q.measurement_snapshot,q.actor_name AS reviewer,q.created_at AS approved_at
     FROM agroscan.field_report_samples i
     JOIN agroscan.quality_decisions q ON q.organization_id=i.organization_id AND q.sample_id=i.sample_id AND q.id=i.approval_id
     WHERE i.organization_id=$1 AND i.report_id=$2 ORDER BY i.context->>'code',i.sample_id`,
    [organization, id],
  );
  return {
    ...document,
    context: fieldReportContext.parse(document.context),
    samples: rows.map(({ measurement_snapshot, context, ...row }) => ({
      ...row,
      context: reportContext.parse(context),
      measurements: workReportMeasurements.parse(measurement_snapshot),
    })),
  };
}
