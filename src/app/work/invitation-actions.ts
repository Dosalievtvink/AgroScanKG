"use server";

import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { roles } from "@/domain";
import { canIssueWorkInvite } from "@/domain/work-quality";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";

export type InvitationState = { message: string; invitation?: string };
const schema = z.object({
  organization: z.uuid(),
  email: z
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  role: z.enum(["laboratory-specialist", "agronomist", "field-specialist"]),
});

export async function issueWorkInvitation(
  _: InvitationState,
  form: FormData,
): Promise<InvitationState> {
  const { user } = await requireWorkSession();
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { message: "Укажите корректную почту и роль сотрудника." };
  const { organization, email, role } = parsed.data;
  const token = randomBytes(32).toString("hex");
  try {
    const written = await withTransaction(async (db) => {
      const {
        rows: [membership],
      } = await db.query(
        "SELECT role FROM agroscan.memberships WHERE organization_id=$1 AND identity_subject=$2 FOR SHARE",
        [organization, user.id],
      );
      const scope = z.enum(roles).safeParse(membership?.role);
      if (!scope.success || !canIssueWorkInvite(scope.data)) return false;
      const hash = createHash("sha256").update(token).digest("hex");
      await db.query(
        `INSERT INTO agroscan.work_invites (token_hash,organization_id,email,role,expires_at)
        VALUES ($1,$2,$3,$4,now()+interval '48 hours')`,
        [hash, organization, email, role],
      );
      return true;
    });
    if (!written)
      return { message: "У вас нет прав на приглашение сотрудников." };
  } catch {
    return { message: "Не удалось создать приглашение." };
  }
  return {
    message: "Одноразовая ссылка действует 48 часов.",
    invitation: "/work/activate#" + token,
  };
}
