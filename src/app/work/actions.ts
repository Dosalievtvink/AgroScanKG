"use server";

import { createHash, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { workAuthEnabled } from "@/server/auth";
import { postgres, withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { can, roles } from "@/domain";

export type ActionState = { message: string; ok: boolean };

const activateInput = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string().trim().min(2).max(120),
  email: z
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  password: z.string().min(12).max(128),
});

export async function activateInvite(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const parsed = activateInput.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      ok: false,
      message: "Проверьте код приглашения, имя, почту и пароль от 12 символов.",
    };
  if (!workAuthEnabled())
    return { ok: false, message: "Серверный вход временно недоступен." };
  const { token, name, email, password } = parsed.data;
  const key = createHash("sha256").update(token).digest("hex");
  const invalid = {
    ok: false,
    message: "Приглашение недействительно или уже использовано.",
  };

  try {
    const find = `SELECT organization_id, role FROM agroscan.work_invites
      WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > now()
        AND (email IS NULL OR email = $2)`;
    if (!(await postgres().query(find, [key, email])).rowCount) return invalid;

    const passwordHash = await hashPassword(password);
    const id = randomUUID();
    const activated = await withTransaction(async (db) => {
      const { rows } = await db.query<{
        organization_id: string;
        role: string;
      }>(find + " FOR UPDATE", [key, email]);
      const membership = rows[0];
      if (!membership) return false;
      await db.query(
        'INSERT INTO agroscan_auth."user" (id, name, email) VALUES ($1,$2,$3)',
        [id, name, email],
      );
      await db.query(
        `INSERT INTO agroscan_auth.account (id,"accountId","providerId","userId",password)
        VALUES ($1,$2,'credential',$2,$3)`,
        [randomUUID(), id, passwordHash],
      );
      await db.query(
        `INSERT INTO agroscan.memberships (organization_id,identity_subject,role)
        VALUES ($1,$2,$3)`,
        [membership.organization_id, id, membership.role],
      );
      await db.query(
        "UPDATE agroscan.work_invites SET consumed_at=now() WHERE token_hash=$1",
        [key],
      );
      return true;
    });
    if (!activated) return invalid;
  } catch {
    return {
      ok: false,
      message:
        "Не удалось принять приглашение. Проверьте почту и попробуйте снова.",
    };
  }

  redirect("/work/login?activated=1");
}

const common = {
  organization: z.uuid(),
  name: z.string().trim().min(2).max(120),
};
const createInput = z.discriminatedUnion("kind", [
  z.object({ ...common, kind: z.literal("customers") }),
  z.object({ ...common, kind: z.literal("farms"), customer: z.uuid() }),
  z.object({
    ...common,
    kind: z.literal("fields"),
    farm: z.uuid(),
    code: z.string().trim().min(1).max(48),
    area: z
      .string()
      .trim()
      .regex(/^\d+(?:[.,]\d{1,5})?$/)
      .transform((value) => Number(value.replace(",", ".")))
      .pipe(z.number().positive().max(10_000_000)),
  }),
]);

export async function createWorkRecord(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireWorkSession();
  const parsed = createInput.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { ok: false, message: "Проверьте обязательные поля." };
  const input = parsed.data;
  try {
    await withTransaction(async (db) => {
      const { rows } = await db.query<{ role: unknown }>(
        "SELECT role FROM agroscan.memberships WHERE organization_id = $1 AND identity_subject = $2 FOR SHARE",
        [input.organization, session.user.id],
      );
      const role = z.enum(roles).safeParse(rows[0]?.role);
      if (!role.success || role.data === "field-specialist" || !can(role.data, input.kind, "create"))
        throw new Error("denied");
      const id = randomUUID();
      if (input.kind === "customers") {
        await db.query(
          "INSERT INTO agroscan.customers (organization_id,id,name) VALUES ($1,$2,$3)",
          [input.organization, id, input.name],
        );
      } else if (input.kind === "farms") {
        await db.query(
          "INSERT INTO agroscan.farms (organization_id,id,customer_id,name) VALUES ($1,$2,$3,$4)",
          [input.organization, id, input.customer, input.name],
        );
      } else {
        await db.query(
          "INSERT INTO agroscan.fields (organization_id,id,farm_id,code,name,area_ha) VALUES ($1,$2,$3,$4,$5,$6)",
          [
            input.organization,
            id,
            input.farm,
            input.code,
            input.name,
            input.area,
          ],
        );
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message === "denied")
      return { ok: false, message: "У вас нет прав на эту операцию." };
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    )
      return {
        ok: false,
        message: "Этот код поля уже используется в организации.",
      };
    return {
      ok: false,
      message:
        "Не удалось сохранить запись. Проверьте выбранную организацию и связанные записи.",
    };
  }
  revalidatePath("/work/" + input.organization);
  return { ok: true, message: "Запись сохранена." };
}
