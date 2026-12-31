"use server";
import { z } from "zod";
import { requireWorkSession } from "@/server/work-access";
import { withTransaction } from "@/server/database";
import { revalidatePath } from "next/cache";
export async function cancelRequest(
  id: string,
  org: string | null,
  form: FormData,
) {
  const { user } = await requireWorkSession();
  const reason = z.string().trim().min(1).max(500).parse(form.get("reason"));
  await withTransaction(async (db) => {
    const {
      rows: [request],
    } = await db.query(
      `SELECT organization_id FROM agroscan.analysis_requests r WHERE field_id=$1 AND cancellation IS NULL AND
 (($3::uuid IS NULL AND subject=$2) OR (organization_id=$3 AND EXISTS(SELECT FROM agroscan.memberships m WHERE m.organization_id=r.organization_id AND m.identity_subject=$2 AND m.role IN ('organization-admin','super-admin')))) FOR UPDATE`,
      [z.uuid().parse(id), user.id, z.uuid().nullable().parse(org)],
    );
    if (!request) return;
    await db.query(
      `UPDATE agroscan.analysis_requests SET cancellation=$3 WHERE field_id=$1 AND organization_id=$2 AND NOT EXISTS(SELECT FROM agroscan.samples WHERE organization_id=$2 AND field_id=$1 AND control_kind IS NULL AND status<>'rejected')`,
      [id, request.organization_id, reason],
    );
  });
  revalidatePath("/my-requests");
  revalidatePath("/my-requests/" + id);
  if (org) revalidatePath("/work/" + org + "/visits");
}
