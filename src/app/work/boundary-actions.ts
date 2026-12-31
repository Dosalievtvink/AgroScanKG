"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/domain";
import { maxBoundaryBytes, parseFieldGeoJson } from "@/features/gis/boundary";
import { withTransaction } from "@/server/database";
import { requireWorkSession, workMembershipRole } from "@/server/work-access";
import type { ActionState } from "./actions";

const boundaryInput = z.object({
  organization: z.uuid(),
  field: z.uuid(),
  version: z.coerce.number().int().nonnegative(),
  geometry: z.string().max(maxBoundaryBytes),
});

export async function updateWorkBoundary(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkSession();
  const input = boundaryInput.safeParse(Object.fromEntries(form));
  if (!input.success)
    return { ok: false, message: "Проверьте поля формы и размер GeoJSON." };
  const { organization, field, version, geometry } = input.data;
  let boundary: string;
  try {
    boundary = JSON.stringify(parseFieldGeoJson(geometry));
  } catch {
    return {
      ok: false,
      message:
        "Укажите замкнутый Polygon или MultiPolygon в GeoJSON до 250 КБ.",
    };
  }

  try {
    const error = await withTransaction(async (db) => {
      const role = await workMembershipRole(db, organization, user.id);
      if (!role || !can(role, "fields", "update"))
        return "У вас нет прав на изменение контура.";
      const {
        rows: [record],
      } = await db.query<{ boundary_version: number }>(
        "SELECT boundary_version FROM agroscan.fields WHERE organization_id=$1 AND id=$2 FOR UPDATE",
        [organization, field],
      );
      if (!record) return "Поле не найдено в вашей организации.";
      if (record.boundary_version !== version)
        return "Контур уже изменён. Обновите карточку поля.";

      const {
        rows: [shape],
      } = await db.query<{ valid: boolean; same: boolean }>(
        `WITH input AS (SELECT ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($3::text),4326)) AS shape)
         SELECT ST_IsValid(input.shape) AND NOT ST_IsEmpty(input.shape) AS valid,
           CASE WHEN ST_IsValid(input.shape) THEN COALESCE(ST_Equals(input.shape,f.boundary),false) ELSE false END AS same
         FROM input,agroscan.fields f WHERE f.organization_id=$1 AND f.id=$2`,
        [organization, field, boundary],
      );
      if (!shape.valid)
        return "PostGIS отклонил контур. Проверьте пересечения линий и расположение внутренних колец.";
      if (shape.same) return null;
      await db.query(
        `WITH revised AS (
           UPDATE agroscan.fields SET boundary=ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($3::text),4326)),
             boundary_version=boundary_version+1,updated_at=clock_timestamp()
           WHERE organization_id=$1 AND id=$2 RETURNING organization_id,id,boundary_version,boundary
         )
         INSERT INTO agroscan.field_boundary_versions (organization_id,field_id,version,boundary,actor_id,actor_name)
         SELECT organization_id,id,boundary_version,boundary,$4,$5 FROM revised`,
        [organization, field, boundary, user.id, user.name],
      );
      return null;
    });
    if (error) return { ok: false, message: error };
  } catch {
    return { ok: false, message: "Не удалось сохранить контур поля." };
  }
  revalidatePath(`/work/${organization}/fields/${field}`);
  revalidatePath(`/work/${organization}/gis`);
  return { ok: true, message: "Граница сохранена." };
}
