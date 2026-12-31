"use server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireWorkSession } from "@/server/work-access";
import { withTransaction } from "@/server/database";

export async function updateVisit(
  org: string,
  field: string,
  operation: "assign" | "collect",
  form: FormData,
) {
  const { user } = await requireWorkSession();
  if (!z.uuid().safeParse(org).success || !z.uuid().safeParse(field).success)
    throw Error("Некорректный участок");
  await withTransaction(async (db) => {
    const {
      rows: [membership],
    } = await db.query(
      "SELECT role FROM agroscan.memberships WHERE organization_id=$1 AND identity_subject=$2 FOR SHARE",
      [org, user.id],
    );
    const allowed =
      operation === "assign"
        ? ["super-admin", "organization-admin"].includes(membership?.role)
        : operation === "collect" && membership?.role === "field-specialist";
    if (!allowed) throw Error("Нет доступа");
    const request = await db.query(
      `SELECT 1 FROM agroscan.analysis_requests
   WHERE organization_id=$1 AND field_id=$2 AND cancellation IS NULL AND ($3::boolean OR specialist=$4)
   FOR UPDATE`,
      [org, field, operation === "assign", user.id],
    );
    if (!request.rowCount) throw Error("Нет доступа");
    if (operation === "collect") {
      await db.query(
        `INSERT INTO agroscan.samples(organization_id,id,field_id,code,material,collected_at,collected_by) SELECT $1,$2,$3,$4,'soil',now(),$5 WHERE NOT EXISTS (SELECT 1 FROM agroscan.samples WHERE organization_id=$1 AND field_id=$3 AND control_kind IS NULL AND status<>'rejected')`,
        [org, randomUUID(), field, "SOIL-" + randomUUID(), user.id],
      );
      return;
    }

    const day = z.iso.date().parse(form.get("day"));
    const result = await db.query(
      `UPDATE agroscan.analysis_requests SET visit_date=$3,specialist=$4 WHERE organization_id=$1 AND field_id=$2 AND NOT EXISTS (SELECT 1 FROM agroscan.samples WHERE organization_id=$1 AND field_id=$2 AND control_kind IS NULL AND status<>'rejected')
 AND EXISTS(SELECT 1 FROM agroscan.memberships WHERE organization_id=$1 AND identity_subject=$4 AND role='field-specialist')`,
      [org, field, day, form.get("specialist")],
    );
    if (!result.rowCount) throw Error("Проверьте специалиста");
  });
  revalidatePath(`/work/${org}/visits`);
}
