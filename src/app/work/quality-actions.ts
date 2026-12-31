"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  isIndependentWorkReviewer,
  workDecisions,
  workDecisionNeedsReason,
  workQualityChoices,
  workStatusAfterDecision,
  type WorkSampleStatus,
} from "@/domain/work-quality";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { workLabRole } from "@/server/work-laboratory";
import { workCheckState } from "@/server/work-quality-operations";
import type { ActionState } from "./actions";

const decisionInput = z
  .object({
    organization: z.uuid(),
    sample: z.uuid(),
    decision: z.enum(workDecisions),
    reason: z.string().trim().max(1500).default(""),
  })
  .refine(
    ({ decision, reason }) =>
      !workDecisionNeedsReason(decision) || reason.length >= 3,
    { path: ["reason"], message: "Укажите причину решения." },
  );

export async function decideWorkQuality(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkSession();
  const parsed = decisionInput.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Проверьте решение.",
    };
  const { organization, sample, decision, reason } = parsed.data;
  try {
    const error = await withTransaction(async (db) => {
      const role = await workLabRole(db, organization, user.id);
      if (!role) return "Доступ к пробе запрещён.";
      const {
        rows: [record],
      } = await db.query<{
        status: WorkSampleStatus;
        submitted_by: string | null;
      }>(
        "SELECT status, submitted_by FROM agroscan.samples WHERE organization_id=$1 AND id=$2 FOR UPDATE",
        [organization, sample],
      );
      if (
        !record ||
        !workQualityChoices(role, record.status).includes(decision)
      )
        return "Решение недоступно для этой пробы или вашей роли.";
      let snapshot: string | null = null;
      if (
        decision === "submit" ||
        decision === "check" ||
        decision === "approve"
      ) {
        const { rows } = await db.query<{ recorded_by: string | null }>(
          `SELECT m.id,m.analyte,m.value::text,m.unit,m.qualifier,m.method,m.measured_at,m.recorded_by,m.notes,
             m.replicate_number,i.code AS instrument_code,i.name AS instrument_name,
             m.import_job_id,m.import_row,b.file_name AS import_file,m.method_profile_id,p.reference AS method_reference
           FROM agroscan.measurements m LEFT JOIN agroscan.lab_instruments i
             ON i.organization_id=m.organization_id AND i.id=m.instrument_id
           LEFT JOIN agroscan.lab_measurement_imports b ON b.organization_id=m.organization_id AND b.id=m.import_job_id
           LEFT JOIN agroscan.lab_method_profiles p ON p.organization_id=m.organization_id AND p.id=m.method_profile_id
           WHERE m.organization_id=$1 AND m.sample_id=$2 AND m.withdrawn_at IS NULL
           ORDER BY m.analyte,m.unit,m.method,m.replicate_number,m.id`,
          [organization, sample],
        );
        if (rows.length === 0) return "Сначала добавьте измерение.";
        if (decision === "approve") {
          if (
            !isIndependentWorkReviewer(
              user.id,
              record.submitted_by,
              rows.map(({ recorded_by }) => recorded_by),
            )
          ) {
            return "Утверждение должен выполнить сотрудник, который не вносил измерения и не отправлял пробу на проверку.";
          }
          snapshot = JSON.stringify(rows);
        }
        if (decision !== "submit") {
          const check = await workCheckState(db, organization, sample);
          if (check.has_deviation)
            return "Сначала закройте открытое отклонение методики.";
          if (decision === "approve" && !check.checked)
            return "Сначала отметьте проверку результатов.";
          if (decision === "check" && check.checked)
            return "Проверка уже отмечена.";
        }
      }
      const submittedBy =
        decision === "submit"
          ? user.id
          : decision === "approve" || decision === "check"
            ? record.submitted_by
            : null;
      await db.query(
        `INSERT INTO agroscan.quality_decisions
        (organization_id,id,sample_id,decision,actor_id,actor_name,reason,measurement_snapshot)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [
          organization,
          randomUUID(),
          sample,
          decision,
          user.id,
          user.name,
          reason || null,
          snapshot,
        ],
      );
      await db.query(
        "UPDATE agroscan.samples SET status=$3, submitted_by=$4 WHERE organization_id=$1 AND id=$2",
        [organization, sample, workStatusAfterDecision[decision], submittedBy],
      );
      return null;
    });
    if (error) return { ok: false, message: error };
  } catch {
    return {
      ok: false,
      message: "Не удалось сохранить решение контроля качества.",
    };
  }
  const path = "/work/" + organization + "/laboratory";
  revalidatePath(path);
  revalidatePath(path + "/quality");
  revalidatePath(path + "/" + sample);
  if (decision === "approve" || decision === "reopen") {
    revalidatePath(`/work/${organization}/gis`);
    revalidatePath(`/work/${organization}/reports`);
    revalidatePath("/work/[organization]/reports/[report]", "page");
  }
  return { ok: true, message: "Решение сохранено." };
}
