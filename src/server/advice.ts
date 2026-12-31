import "server-only";
import { z } from "zod";
import { withTransaction } from "./database";
import { workReportRole, getWorkReport } from "./work-reports";
const text = z.string().trim().min(1).max(500);
export const planSchema = z.object({
  summary: text,
  source: text,
  fertilizer: text,
  rate: z.coerce.number().nonnegative().max(1000000),
  timing: text,
  method: text,
  ratings: z.array(z.enum(["low", "normal", "high"])).min(1),
});
export type Plan = z.infer<typeof planSchema>;
export async function adviceHistory(
  org: string,
  report: string,
  user: string,
  form?: FormData,
) {
  return withTransaction(async (db) => {
    if ((await workReportRole(db, org, user)) !== "agronomist") return null;
    const lock = await db.query(
      `SELECT 1 FROM agroscan.laboratory_reports l JOIN agroscan.samples s ON (s.organization_id,s.id)=(l.organization_id,l.sample_id) JOIN agroscan.analysis_requests r ON (r.organization_id,r.field_id)=(s.organization_id,s.field_id) WHERE l.organization_id=$1 AND l.id=$2 AND r.cancellation IS NULL AND s.control_kind IS NULL AND s.material='soil' FOR UPDATE OF s`,
      [org, report],
    );
    if (!lock.rowCount) return null;
    const doc = await getWorkReport(db, org, report);
    if (!doc?.current) return null;
    const { rows } = await db.query<{
      plan: Plan;
      approved: boolean;
      revision: string;
      created_at: Date;
    }>(
      "SELECT plan,approved,revision,created_at FROM agroscan.farmer_advice WHERE organization_id=$1 AND report_id=$2 ORDER BY revision DESC",
      [org, report],
    );
    if (form) {
      if (form.get("revision") !== (rows[0]?.revision ?? ""))
        throw Error("Обновите отчёт");
      const plan = planSchema.parse({
        ...Object.fromEntries(form),
        rate: z.string().trim().min(1).parse(form.get("rate")),
        ratings: form.getAll("rating"),
      });
      if (plan.ratings.length !== doc.measurements.length)
        throw Error("Обновите измерения");
      await db.query(
        "INSERT INTO agroscan.farmer_advice(organization_id,report_id,author,approved,plan) VALUES($1,$2,$3,$4,$5)",
        [org, report, user, form.get("mode") === "approve", plan],
      );
    }
    return rows;
  });
}
