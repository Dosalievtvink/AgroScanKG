import "server-only";
import { redirect } from "next/navigation";
import { postgres } from "./database";
import { currentWorkSession } from "./work-access";
import { workReportMeasurements } from "./work-reports";
import { planSchema } from "./advice";

export async function ownRequests(fieldId?: string) {
  const session = await currentWorkSession();
  if (!session) redirect("/work/login?intake=1&requests=1");
  const { rows } = await postgres().query<{
    id: string;
    name: string;
    area: number;
    village: string;
    crop: string | null;
    created: Date;
    day: string | null;
    cancellation: string | null;
    status: string | null;
    collected: Date | null;
    plan: unknown;
    measurements: unknown;
  }>(
    `SELECT f.id,f.name,f.area_ha::float8 area,r.village_name village,r.details->>'crop' crop,r.created_at created,r.visit_date::text AS day,r.cancellation,s.status,s.collected_at collected,a.plan,CASE WHEN a.plan IS NOT NULL THEN q.measurement_snapshot END measurements
 FROM agroscan.analysis_requests r
 JOIN agroscan.fields f ON (f.organization_id,f.id)=(r.organization_id,r.field_id)
 JOIN agroscan.intake_clients c ON (c.organization_id,c.farm_id,c.subject)=(r.organization_id,f.farm_id,r.subject)
 LEFT JOIN LATERAL (SELECT id,status,collected_at FROM agroscan.samples WHERE organization_id=r.organization_id AND field_id=r.field_id AND material='soil' AND control_kind IS NULL AND status<>'rejected' ORDER BY collected_at DESC,id DESC LIMIT 1) s ON true
 LEFT JOIN LATERAL (SELECT id,decision,measurement_snapshot FROM agroscan.quality_decisions WHERE organization_id=r.organization_id AND sample_id=s.id ORDER BY created_at DESC,id DESC LIMIT 1) q ON s.status='approved'
 LEFT JOIN LATERAL (SELECT id,approval_id FROM agroscan.laboratory_reports WHERE organization_id=r.organization_id AND sample_id=s.id ORDER BY version DESC LIMIT 1) l ON q.decision='approve' AND l.approval_id=q.id
 LEFT JOIN LATERAL (SELECT plan FROM agroscan.farmer_advice WHERE organization_id=r.organization_id AND report_id=l.id AND approved ORDER BY revision DESC LIMIT 1) a ON r.cancellation IS NULL AND NOT EXISTS(SELECT FROM agroscan.measurements m WHERE m.organization_id=r.organization_id AND m.sample_id=s.id AND m.withdrawn_at IS NOT NULL AND q.measurement_snapshot @> jsonb_build_array(jsonb_build_object('id',m.id)))
 WHERE r.subject=$1 AND ($2::uuid IS NULL OR r.field_id=$2) ORDER BY r.created_at DESC`,
    [session.user.id, fieldId ?? null],
  );
  return rows.map(
    ({ plan, measurements, ...r }) =>
      ({
        ...r,
        stage: r.cancellation
          ? "cancelled"
          : plan
            ? "ready"
            : r.status === "registered"
              ? "collected"
              : r.status
                ? "testing"
                : r.day
                  ? "assigned"
                  : "accepted",
        result:
          fieldId && plan
            ? {
                ...planSchema.parse(plan),
                measurements: workReportMeasurements
                  .parse(measurements)
                  .map(({ analyte, value, unit, qualifier, method }) => ({
                    analyte,
                    value,
                    unit,
                    qualifier,
                    method,
                  })),
                total: planSchema.parse(plan).rate * r.area,
              }
            : null,
      }) as const,
  );
}
export type OwnRequest = Awaited<ReturnType<typeof ownRequests>>[number];
