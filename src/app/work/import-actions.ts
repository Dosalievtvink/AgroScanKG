"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  canImportMeasurements,
  MeasurementImportError,
  type MeasurementImportJob,
  type MeasurementImportPreview,
  type Role,
} from "@/domain";
import { withTransaction } from "@/server/database";
import { currentWorkSession, workMembershipRole } from "@/server/work-access";
import {
  insertWorkImport,
  planWorkImport,
} from "@/server/work-measurement-import";

const organizationId = z.uuid();
const batch = z.object({
  organization: organizationId,
  rows: z
    .array(
      z.object({
        sampleCode: z.string().trim().min(1).max(120),
        rowNumber: z.number().int().min(2).max(5_242_881),
        input: z.unknown(),
      }),
    )
    .min(1)
    .max(2000),
});
const commitBatch = batch.extend({
  requestId: z.uuid(),
  instrument: z.uuid().nullable(),
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[^/\\]+\.(csv|xlsx)$/i)
    .refine((name) =>
      [...name].every((character) => character.charCodeAt(0) >= 32),
    ),
});

type Reply<T> =
  { ok: true; data: T } | { ok: false; message: string; rowNumber?: number };
const denied = {
  ok: false,
  message: "Импорт доступен лаборантам и администраторам организации.",
} as const;
const invalid = {
  ok: false,
  message: "Проверьте данные импорта и загрузите файл заново.",
} as const;

export async function previewWorkImport(
  request: unknown,
): Promise<Reply<MeasurementImportPreview>> {
  const session = await currentWorkSession();
  if (!session) return denied;
  const parsed = batch.safeParse(request);
  if (!parsed.success) return invalid;
  const { organization, rows } = parsed.data;
  try {
    return await withTransaction(async (db) => {
      const role = await workMembershipRole(db, organization, session.user.id);
      if (!role || !canImportMeasurements(role)) return denied;
      const { accepted, issues } = await planWorkImport(
        db,
        organization,
        rows,
        false,
      );
      return { ok: true, data: { valid: accepted.length, issues } };
    });
  } catch {
    return { ok: false, message: "Не удалось проверить строки в лаборатории." };
  }
}

export async function commitWorkImport(
  request: unknown,
): Promise<Reply<{ inserted: number }>> {
  const session = await currentWorkSession();
  if (!session) return denied;
  const parsed = commitBatch.safeParse(request);
  if (!parsed.success) return invalid;
  const { organization, requestId, instrument, fileName, rows } = parsed.data;
  const hash = createHash("sha256")
    .update(JSON.stringify({ instrument, fileName, rows }))
    .digest("hex");
  const operator = session.user.id;
  try {
    const result = await withTransaction(
      async (db): Promise<Reply<{ inserted: number }>> => {
        const role = await workMembershipRole(db, organization, operator);
        if (!role || !canImportMeasurements(role)) return denied;
        const entry = await db.query(
          `INSERT INTO agroscan.lab_measurement_imports (organization_id,id,request_hash,file_name,inserted,operator_id,operator_role)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (organization_id,id) DO NOTHING`,
          [
            organization,
            requestId,
            hash,
            fileName,
            rows.length,
            operator,
            role,
          ],
        );
        if (!entry.rowCount) {
          const {
            rows: [saved],
          } = await db.query<{
            request_hash: string;
            operator_id: string;
            inserted: number;
          }>(
            `SELECT request_hash,operator_id,inserted FROM agroscan.lab_measurement_imports WHERE organization_id=$1 AND id=$2`,
            [organization, requestId],
          );
          return saved?.request_hash === hash && saved.operator_id === operator
            ? { ok: true, data: { inserted: saved.inserted } }
            : {
                ok: false,
                message: "Параметры загрузки изменились. Выберите файл заново.",
              };
        }
        if (instrument) {
          const found = await db.query(
            "SELECT 1 FROM agroscan.lab_instruments WHERE organization_id=$1 AND id=$2 FOR SHARE",
            [organization, instrument],
          );
          if (!found.rowCount)
            throw new MeasurementImportError({
              rowNumber: rows[0].rowNumber,
              code: "not-found",
              message: "Прибор отсутствует в организации.",
            });
        }
        const plan = await planWorkImport(db, organization, rows, true);
        if (plan.issues.length > 0)
          throw new MeasurementImportError(plan.issues[0]);
        await insertWorkImport(
          db,
          organization,
          requestId,
          operator,
          instrument,
          plan.accepted,
        );
        return { ok: true, data: { inserted: plan.accepted.length } };
      },
    );
    if (result.ok) {
      revalidatePath(`/work/${organization}/laboratory/import`);
      revalidatePath("/work/[organization]/laboratory/[sample]", "page");
    }
    return result;
  } catch (error) {
    return error instanceof MeasurementImportError
      ? { ok: false, message: error.message, rowNumber: error.rowNumber }
      : {
          ok: false,
          message: "Не удалось сохранить импорт. Повторите попытку.",
        };
  }
}

export async function listWorkImports(
  organization: string,
): Promise<Reply<MeasurementImportJob[]>> {
  const session = await currentWorkSession();
  if (!session) return denied;
  if (!organizationId.safeParse(organization).success) return invalid;
  try {
    return await withTransaction(async (db) => {
      const role = await workMembershipRole(db, organization, session.user.id);
      if (!role || !canImportMeasurements(role)) return denied;
      const { rows } = await db.query<{
        id: string;
        file_name: string;
        inserted: number;
        operator_role: Role;
        created_at: Date;
      }>(
        `SELECT id,file_name,inserted,operator_role,created_at FROM agroscan.lab_measurement_imports
         WHERE organization_id=$1 ORDER BY created_at DESC,id LIMIT 100`,
        [organization],
      );
      return {
        ok: true,
        data: rows.map((row) => ({
          id: row.id,
          organizationId: organization,
          fileName: row.file_name,
          inserted: row.inserted,
          operatorRole: row.operator_role,
          createdAt: row.created_at.toISOString(),
          updatedAt: row.created_at.toISOString(),
        })),
      };
    });
  } catch {
    return { ok: false, message: "Не удалось загрузить журнал импорта." };
  }
}
