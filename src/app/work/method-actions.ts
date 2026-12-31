"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageLabMethods, sampleTypes } from "@/domain";
import { measurementDefinitionSchema } from "@/domain/validation";
import { withTransaction } from "@/server/database";
import { requireWorkSession, workMembershipRole } from "@/server/work-access";
import type { ActionState } from "./actions";

const createMethod = measurementDefinitionSchema.safeExtend({
  organization: z.uuid(),
  kind: z.literal("create"),
  material: z.enum(sampleTypes),
  reference: z.string().trim().max(250),
});
const changeStatus = z.object({
  organization: z.uuid(),
  profile: z.uuid(),
  kind: z.enum(["archive", "restore"]),
});
const payload = z.discriminatedUnion("kind", [createMethod, changeStatus]);

export async function saveLabMethod(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkSession();
  const parsed = payload.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Проверьте заполнение карточки методики.",
    };
  const input = parsed.data;
  try {
    const error = await withTransaction(async (db) => {
      const role = await workMembershipRole(db, input.organization, user.id);
      if (!role || !canManageLabMethods(role))
        return "У вас нет прав на изменение справочника.";
      if (input.kind === "create") {
        const result = await db.query(
          `INSERT INTO agroscan.lab_method_profiles (organization_id,id,material,analyte,unit,method,reference,created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (organization_id,material,analyte,unit,method) WHERE archived_at IS NULL DO NOTHING`,
          [
            input.organization,
            randomUUID(),
            input.material,
            input.analyte,
            input.unit,
            input.method,
            input.reference || null,
            user.id,
          ],
        );
        return result.rowCount
          ? null
          : "Такая методика уже есть в справочнике этого материала.";
      }
      const archive = input.kind === "archive";
      const result = await db.query(
        `UPDATE agroscan.lab_method_profiles SET archived_at=CASE WHEN $3::boolean THEN clock_timestamp() ELSE NULL END,
           archived_by=CASE WHEN $3 THEN $4 ELSE NULL END
         WHERE organization_id=$1 AND id=$2 AND (archived_at IS NULL)=$3`,
        [input.organization, input.profile, archive, user.id],
      );
      return result.rowCount
        ? null
        : "Запись недоступна или уже изменила статус.";
    });
    if (error) return { ok: false, message: error };
  } catch (error) {
    const duplicate =
      error instanceof Error && "code" in error && error.code === "23505";
    return {
      ok: false,
      message: duplicate
        ? "В справочнике уже есть такая действующая методика."
        : "Не удалось сохранить методику.",
    };
  }
  revalidatePath(`/work/${input.organization}/laboratory/methods`);
  revalidatePath("/work/[organization]/laboratory/[sample]", "page");
  return { ok: true, message: "Справочник обновлён." };
}
