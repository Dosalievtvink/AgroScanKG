"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  can,
  canWriteMeasurements,
  roles,
  sampleTypes,
  type SampleType,
} from "@/domain";
import { measurementSchema } from "@/domain/validation";
import { canReceiveWorkSample, workTime } from "@/domain/work-laboratory";
import { workControlKinds, type WorkSampleStatus } from "@/domain/work-quality";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import { lockMethodProfile } from "@/server/work-method-profiles";
import type { ActionState } from "./actions";

const shared = { organization: z.uuid() };
const coordinates = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine(
      (value) => !value || /^[-+]?\d+(?:[.,]\d+)?$/.test(value),
      "Укажите координату числом.",
    )
    .transform((value) => (value ? Number(value.replace(",", ".")) : undefined))
    .pipe(z.number().min(min).max(max).optional());
const sample = z
  .object({
    ...shared,
    kind: z.literal("sample"),
    field: z.uuid(),
    code: z.string().trim().min(1).max(48),
    material: z.enum(sampleTypes),
    collected: workTime,
    latitude: coordinates(-90, 90),
    longitude: coordinates(-180, 180),
    controlKind: z.union([z.literal(""), z.enum(workControlKinds)]).default(""),
    controlReference: z.string().trim().max(500).default(""),
  })
  .refine(
    ({ latitude, longitude }) =>
      (latitude === undefined) === (longitude === undefined),
    "Укажите широту и долготу вместе.",
  )
  .refine(
    ({ controlKind, controlReference }) =>
      controlKind ? controlReference.length >= 3 : !controlReference,
    "Для контрольной пробы укажите тип и описание контроля.",
  );
const receive = z.object({
  ...shared,
  kind: z.literal("receive"),
  sample: z.uuid(),
});
const withdraw = z.object({
  ...shared,
  kind: z.literal("withdraw"),
  sample: z.uuid(),
  measurement: z.uuid(),
  reason: z.string().trim().min(3, "Укажите причину исключения.").max(1500),
});
const measurement = z.object({
  ...shared,
  kind: z.literal("measurement"),
  sample: z.uuid(),
  analyte: z.string().default(""),
  unit: z.string().default(""),
  method: z.string().default(""),
  profile: z.union([z.literal(""), z.uuid()]).default(""),
  notes: z.string(),
  qualifier: measurementSchema.shape.qualifier,
  measuredAt: workTime,
  instrument: z.union([z.literal(""), z.uuid()]).default(""),
  value: z
    .string()
    .trim()
    .regex(/^[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:e[-+]?\d+)?$/i)
    .transform((value) => Number(value.replace(",", ".")))
    .pipe(z.number()),
});
const inputSchema = z.discriminatedUnion("kind", [
  sample,
  receive,
  measurement,
  withdraw,
]);

type LabSample = {
  status: WorkSampleStatus;
  material: SampleType;
  collected_at: Date;
  received_at: Date | null;
};
type Failure = "denied" | "missing" | "stage" | "time";
const errors: Record<Failure, string> = {
  denied: "У вас нет прав на эту операцию.",
  missing: "Проба не найдена в вашей организации.",
  stage: "Проба уже принята или ещё не принята лабораторией.",
  time: "Время измерения должно быть не раньше времени отбора.",
};

export async function saveWorkLab(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireWorkSession();
  const parsed = inputSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Проверьте данные формы.",
    };
  const input = parsed.data;
  try {
    const result = await withTransaction<Failure | string | null>(
      async (db) => {
        const membership = await db.query(
          "SELECT role FROM agroscan.memberships WHERE organization_id=$1 AND identity_subject=$2 FOR SHARE",
          [input.organization, session.user.id],
        );
        const role = z.enum(roles).safeParse(membership.rows[0]?.role);
        if (!role.success || ["field-specialist","farmer"].includes(role.data)) return "denied";

        if (input.kind === "sample") {
          if (!can(role.data, "samples", "create")) return "denied";
          if (input.collected.getTime() > Date.now())
            return "Время отбора не может быть в будущем.";
          await db.query(
            `INSERT INTO agroscan.samples
          (organization_id,id,field_id,code,material,collected_at,location,collected_by,control_kind,control_reference)
          VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $7::double precision IS NULL THEN NULL
          ELSE ST_SetSRID(ST_MakePoint($7,$8::double precision),4326) END,$9,$10,$11)`,
            [
              input.organization,
              randomUUID(),
              input.field,
              input.code,
              input.material,
              input.collected,
              input.longitude ?? null,
              input.latitude ?? null,
              session.user.id,
              input.controlKind || null,
              input.controlReference || null,
            ],
          );
          return null;
        }

        if (!canReceiveWorkSample(role.data)) return "denied";
        const { rows } = await db.query<LabSample>(
          "SELECT status,material,collected_at,received_at FROM agroscan.samples WHERE organization_id=$1 AND id=$2 FOR UPDATE",
          [input.organization, input.sample],
        );
        const stored = rows[0];
        if (!stored) return "missing";
        if (input.kind === "receive") {
          if (stored.status !== "registered") return "stage";
          await db.query(
            "UPDATE agroscan.samples SET status='received', received_at=now(), received_by=$3 WHERE organization_id=$1 AND id=$2",
            [input.organization, input.sample, session.user.id],
          );
          return null;
        }
        if (
          stored.status !== "received" ||
          !canWriteMeasurements(role.data, stored.status)
        )
          return "stage";
        if (input.kind === "withdraw") {
          const result = await db.query(
            `UPDATE agroscan.measurements
            SET withdrawn_at=clock_timestamp(),withdrawn_by=$4,withdraw_reason=$5
            WHERE organization_id=$1 AND sample_id=$2 AND id=$3 AND withdrawn_at IS NULL`,
            [
              input.organization,
              input.sample,
              input.measurement,
              session.user.id,
              input.reason,
            ],
          );
          return result.rowCount
            ? null
            : "Измерение уже исключено или недоступно.";
        }
        if (input.measuredAt.getTime() < stored.collected_at.getTime())
          return "time";
        if (input.measuredAt.getTime() > Date.now())
          return "Время измерения не может быть в будущем.";
        const profile = input.profile
          ? await lockMethodProfile(
              db,
              input.organization,
              stored.material,
              input.profile,
            )
          : undefined;
        if (input.profile && !profile)
          return "Запись справочника недоступна для этой пробы. Выберите действующую методику.";
        const data = measurementSchema.safeParse({
          analyte: profile?.analyte ?? input.analyte,
          unit: profile?.unit ?? input.unit,
          method: profile?.method ?? input.method,
          notes: input.notes,
          qualifier: input.qualifier,
          measuredAt: input.measuredAt.toISOString(),
          value: input.value,
        });
        if (!data.success)
          return data.error.issues[0]?.message ?? "Проверьте измерение.";
        const value = data.data;
        await db.query(
          `INSERT INTO agroscan.measurements
        (organization_id,id,sample_id,analyte,value,unit,method,qualifier,measured_at,recorded_by,notes,instrument_id,method_profile_id,replicate_number)
        SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,
          greatest(max(m.replicate_number),count(m.id)) + 1
        FROM agroscan.measurements m WHERE m.organization_id=$1 AND m.sample_id=$3
          AND m.analyte=$4 AND m.unit=$6 AND m.method=$7`,
          [
            input.organization,
            randomUUID(),
            input.sample,
            value.analyte,
            value.value,
            value.unit,
            value.method,
            value.qualifier ?? "equals",
            input.measuredAt,
            session.user.id,
            value.notes || null,
            input.instrument || null,
            profile?.id ?? null,
          ],
        );
        return null;
      },
    );
    if (result)
      return {
        ok: false,
        message: Object.hasOwn(errors, result)
          ? errors[result as Failure]
          : result,
      };
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;
    if (code === "23505")
      return { ok: false, message: "Этот код пробы уже используется." };
    if (code === "23503")
      return {
        ok: false,
        message:
          input.kind === "measurement"
            ? "Прибор не найден в вашей организации."
            : "Связанное поле не найдено в вашей организации.",
      };
    return { ok: false, message: "Не удалось сохранить данные лаборатории." };
  }

  const path = "/work/" + input.organization + "/laboratory";
  revalidatePath(path);
  revalidatePath(path + "/quality");
  if (input.kind === "sample")
    revalidatePath(`/work/${input.organization}/gis`);
  if (input.kind !== "sample") revalidatePath(path + "/" + input.sample);
  return {
    ok: true,
    message: input.kind === "receive" ? "Проба принята." : "Запись сохранена.",
  };
}
