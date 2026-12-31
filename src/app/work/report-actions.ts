"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { canCreateFieldReports } from "@/domain";
import {
  fieldReportInput,
  fieldReportSampleLimit,
} from "@/domain/work-field-reports";
import type { WorkSampleStatus } from "@/domain/work-quality";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { saveFieldReport } from "@/server/work-field-reports";
import { workReportRole, type WorkReportContext } from "@/server/work-reports";
import type { ActionState } from "./actions";

const reportInput = z.object({
  organization: z.uuid(),
  sample: z.uuid(),
  approval: z.uuid(),
  conclusion: z.string().trim().max(4000),
  limitations: z.string().trim().max(2000),
});

type Source = Omit<WorkReportContext, "collectedAt"> & {
  collectedAt: Date;
  status: WorkSampleStatus;
  control_kind: string | null;
};
type Result = { id: string } | { error: string };

export async function createWorkReport(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkSession();
  const parsed = reportInput.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { ok: false, message: "Проверьте данные отчёта." };
  const { organization, sample, approval, conclusion, limitations } =
    parsed.data;
  let reportId: string;
  try {
    const result = await withTransaction<Result>(async (db) => {
      const role = await workReportRole(db, organization, user.id);
      if (!role || !canCreateFieldReports(role))
        return { error: "У вас нет прав на формирование отчёта." };
      const {
        rows: [source],
      } = await db.query<Source>(
        `SELECT s.code,s.material,s.collected_at AS "collectedAt",s.status,s.control_kind,
           ST_Y(s.location) AS latitude,ST_X(s.location) AS longitude,
           c.name AS customer,a.name AS farm,f.name AS field,f.code AS "fieldCode"
         FROM agroscan.samples s
         JOIN agroscan.fields f ON f.organization_id=s.organization_id AND f.id=s.field_id
         JOIN agroscan.farms a ON a.organization_id=f.organization_id AND a.id=f.farm_id
         JOIN agroscan.customers c ON c.organization_id=a.organization_id AND c.id=a.customer_id
         WHERE s.organization_id=$1 AND s.id=$2 FOR UPDATE OF s`,
        [organization, sample],
      );
      if (!source) return { error: "Проба не найдена в вашей организации." };
      const { collectedAt, status, control_kind, ...details } = source;
      if (control_kind)
        return { error: "Контрольные пробы остаются в журнале лаборатории." };
      if (status !== "approved")
        return { error: "Для отчёта нужно действующее утверждение пробы." };
      const {
        rows: [latest],
      } = await db.query<{ id: string; decision: string }>(
        `SELECT id,decision FROM agroscan.quality_decisions
         WHERE organization_id=$1 AND sample_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1`,
        [organization, sample],
      );
      if (latest?.decision !== "approve" || latest.id !== approval)
        return {
          error: "Версия утверждения изменилась. Обновите карточку пробы.",
        };

      const context = JSON.stringify({
        ...details,
        collectedAt: collectedAt.toISOString(),
      });
      const {
        rows: [prior],
      } = await db.query<{ id: string; version: number; same: boolean }>(
        `SELECT id,version,(approval_id=$3 AND context=$4::jsonb AND conclusion=$5 AND limitations=$6) AS same
         FROM agroscan.laboratory_reports WHERE organization_id=$1 AND sample_id=$2
         ORDER BY version DESC LIMIT 1`,
        [organization, sample, approval, context, conclusion, limitations],
      );
      if (prior?.same) return { id: prior.id };

      const id = randomUUID();
      await db.query(
        `INSERT INTO agroscan.laboratory_reports
          (organization_id,id,sample_id,approval_id,version,context,conclusion,limitations,created_by,creator_name)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10)`,
        [
          organization,
          id,
          sample,
          approval,
          (prior?.version ?? 0) + 1,
          context,
          conclusion,
          limitations,
          user.id,
          user.name,
        ],
      );
      return { id };
    });
    if ("error" in result) return { ok: false, message: result.error };
    reportId = result.id;
  } catch {
    return { ok: false, message: "Не удалось сохранить отчёт." };
  }
  const base = `/work/${organization}/reports`;
  revalidatePath(base);
  redirect(`${base}/${reportId}`);
}

export async function createWorkFieldReport(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkSession();
  const parsed = fieldReportInput.safeParse({
    ...Object.fromEntries(form),
    sources: form
      .getAll("source")
      .map((source) => (typeof source === "string" ? source.split(":") : null)),
  });
  if (!parsed.success)
    return {
      ok: false,
      message:
        form.get("kind") === "passport"
          ? "Проверьте данные паспорта поля."
          : `Проверьте данные отчёта и выберите от 2 до ${fieldReportSampleLimit} разных проб.`,
    };
  const { organization, field, ...input } = parsed.data;
  let result: Result;
  try {
    result = await withTransaction(async (db) => {
      const role = await workReportRole(db, organization, user.id);
      if (!role || !canCreateFieldReports(role))
        return { error: "У вас нет прав на формирование отчёта." };
      return saveFieldReport(db, organization, field, { ...input, user });
    });
  } catch {
    return { ok: false, message: "Не удалось сохранить отчёт по полю." };
  }
  if ("error" in result) return { ok: false, message: result.error };
  const base = `/work/${organization}/reports/fields`;
  revalidatePath(base);
  redirect(`${base}/${result.id}`);
}
