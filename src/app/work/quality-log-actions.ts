"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { workTime } from "@/domain/work-laboratory";
import {
  canWriteWorkQualityLog,
  workDeviationStage,
  type WorkSampleStatus,
} from "@/domain/work-quality";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { workLabRole } from "@/server/work-laboratory";
import type { ActionState } from "./actions";

const shared = { organization: z.uuid() };
const details = z
  .string()
  .trim()
  .min(3, "Укажите описание или причину.")
  .max(1500);
const event = {
  ...shared,
  instrument: z.uuid(),
  performedAt: workTime,
  details,
};
const inputSchema = z.discriminatedUnion("kind", [
  z.object({
    ...shared,
    kind: z.literal("instrument"),
    code: z.string().trim().min(1).max(48),
    name: z.string().trim().min(1).max(120),
    serial: z.string().trim().max(100),
  }),
  z.object({
    ...event,
    kind: z.literal("calibration"),
    outcome: z.enum(["pass", "fail"]),
  }),
  z.object({ ...event, kind: z.literal("maintenance") }),
  z.object({
    ...shared,
    kind: z.literal("deviation"),
    sample: z.uuid(),
    details,
  }),
  z.object({
    ...shared,
    kind: z.literal("resolve"),
    sample: z.uuid(),
    deviation: z.uuid(),
    details,
  }),
]);

export async function saveWorkQualityLog(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkSession();
  const parsed = inputSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Проверьте запись.",
    };
  const input = parsed.data;
  const { organization } = input;
  try {
    const message = await withTransaction(async (db) => {
      const role = await workLabRole(db, organization, user.id);
      if (!role || !canWriteWorkQualityLog(role))
        return "У вас нет прав на запись в журнал.";
      if (input.kind === "instrument") {
        const result = await db.query(
          `INSERT INTO agroscan.lab_instruments (organization_id,id,code,name,serial_number)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT (organization_id,code) DO NOTHING`,
          [
            organization,
            randomUUID(),
            input.code,
            input.name,
            input.serial || null,
          ],
        );
        return result.rowCount ? null : "Этот код прибора уже используется.";
      }
      if (input.kind === "calibration" || input.kind === "maintenance") {
        if (input.performedAt.getTime() > Date.now())
          return "Укажите время уже проведённой операции.";
        const result = await db.query(
          `INSERT INTO agroscan.lab_instrument_events
             (organization_id,id,instrument_id,kind,outcome,performed_at,details,actor_id,actor_name)
           SELECT organization_id,$3,id,$4,$5,$6,$7,$8,$9 FROM agroscan.lab_instruments
           WHERE organization_id=$1 AND id=$2`,
          [
            organization,
            input.instrument,
            randomUUID(),
            input.kind,
            input.kind === "calibration" ? input.outcome : null,
            input.performedAt,
            input.details,
            user.id,
            user.name,
          ],
        );
        return result.rowCount ? null : "Прибор не найден в вашей организации.";
      }

      const {
        rows: [sample],
      } = await db.query<{ status: WorkSampleStatus }>(
        "SELECT status FROM agroscan.samples WHERE organization_id=$1 AND id=$2 FOR UPDATE",
        [organization, input.sample],
      );
      if (!sample || !workDeviationStage(sample.status))
        return "Проба недоступна для записи отклонения.";
      if (input.kind === "deviation") {
        await db.query(
          `INSERT INTO agroscan.lab_method_deviations
             (organization_id,id,sample_id,details,created_by,creator_name) VALUES ($1,$2,$3,$4,$5,$6)`,
          [
            organization,
            randomUUID(),
            input.sample,
            input.details,
            user.id,
            user.name,
          ],
        );
        return null;
      }
      const result = await db.query(
        `UPDATE agroscan.lab_method_deviations SET resolved_at=clock_timestamp(),resolved_by=$4,resolver_name=$5,resolution=$6
         WHERE organization_id=$1 AND sample_id=$2 AND id=$3 AND resolved_at IS NULL`,
        [
          organization,
          input.sample,
          input.deviation,
          user.id,
          user.name,
          input.details,
        ],
      );
      return result.rowCount ? null : "Отклонение уже закрыто или недоступно.";
    });
    if (message) return { ok: false, message };
  } catch {
    return { ok: false, message: "Не удалось сохранить запись журнала." };
  }
  const base = `/work/${organization}/laboratory`;
  revalidatePath(`${base}/quality`);
  if ("sample" in input) revalidatePath(`${base}/${input.sample}`);
  return { ok: true, message: "Запись сохранена." };
}
