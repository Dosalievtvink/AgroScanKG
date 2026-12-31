"use server";

import { z } from "zod";
import {
  can,
  canReadFieldReports,
  measurementQualifiers,
  sampleTypes,
} from "@/domain";
import type {
  ApprovedDisplayPoint,
  MapMeasurement,
} from "@/features/gis/approved-points";
import { withTransaction } from "@/server/database";
import { currentWorkSession, workMembershipRole } from "@/server/work-access";
import { currentWorkApproval } from "@/server/work-approved-snapshots";

const maxMeasurements = 5000;
const requestSchema = z.object({
  organization: z.uuid(),
  samples: z.uuid().array().max(300),
});
const measurementSchema = z.object({
  id: z.uuid(),
  analyte: z.string(),
  unit: z.string(),
  method: z.string(),
  measured_at: z.iso.datetime(),
  value: z.string().transform(Number).pipe(z.number()),
  qualifier: z.enum(measurementQualifiers),
});

export async function readWorkMapMeasurements(
  organization: string,
  samples: string[],
): Promise<{
  points: ApprovedDisplayPoint[];
  limited: boolean;
} | null> {
  const session = await currentWorkSession();
  const request = requestSchema.safeParse({ organization, samples });
  if (!session || !request.success) return null;
  return withTransaction(async (db) => {
    const role = await workMembershipRole(db, organization, session.user.id);
    if (!role || !can(role, "fields", "read") || !canReadFieldReports(role))
      return null;
    const { rows } = await db.query<{
      id: string;
      code: string;
      material: (typeof sampleTypes)[number];
      approved_at: Date;
      measurement: unknown;
    }>(
      `SELECT s.id,s.code,s.material,q.created_at AS approved_at,m.measurement
       FROM agroscan.samples s
       ${currentWorkApproval}
       CROSS JOIN LATERAL jsonb_array_elements(q.measurement_snapshot) WITH ORDINALITY AS m(measurement,sequence)
       WHERE s.organization_id=$1 AND s.id=ANY($2::uuid[]) AND s.location IS NOT NULL
         AND s.control_kind IS NULL ORDER BY s.collected_at DESC,s.id,m.sequence LIMIT $3`,
      [organization, request.data.samples, maxMeasurements + 1],
    );
    const points = new Map<string, ApprovedDisplayPoint>();
    for (const row of rows.slice(0, maxMeasurements)) {
      const parsed = measurementSchema.safeParse(row.measurement);
      if (!parsed.success) continue;
      const { measured_at, ...value } = parsed.data;
      const measurement: MapMeasurement = { ...value, measuredAt: measured_at };
      let point = points.get(row.id);
      if (!point) {
        point = {
          sample: { id: row.id, code: row.code, type: row.material },
          review: { createdAt: row.approved_at.toISOString() },
          measurements: [],
        };
        points.set(row.id, point);
      }
      point.measurements.push(measurement);
    }
    return {
      points: [...points.values()],
      limited: rows.length > maxMeasurements,
    };
  });
}
