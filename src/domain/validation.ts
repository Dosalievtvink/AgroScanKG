import { z } from "zod";
import { WorkspaceError } from "./rules";
import {
  customerStatuses,
  farmStatuses,
  farmTypes,
  fieldStatuses,
  measurementQualifiers,
  orderStatuses,
  paymentStatuses,
  sampleStatuses,
  sampleTypes,
  type MeasurementInput,
  type Sample,
} from "./types";
import { calculateOrderSubtotal } from "./workflow";

const name = z.string().trim().min(1, "Заполните обязательное поле.").max(120);
const text = z.string().trim().max(200).optional();
const notes = z.string().trim().max(2000).optional();
const email = z
  .union([z.email("Укажите корректный email."), z.literal("")])
  .optional();
const positive = z.number().positive("Введите число больше нуля.");
const nonnegative = z.number().nonnegative("Введите число от нуля.");
const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);

function isDate(value: string): boolean {
  const day = value.slice(0, 10);
  const utc = new Date(`${day}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(
      value,
    ) &&
    Number.isFinite(Date.parse(value)) &&
    Number.isFinite(utc.getTime()) &&
    utc.toISOString().slice(0, 10) === day
  );
}

const date = z.string().refine(isDate, "Введите корректную дату.");

export const measurementDefinitionSchema = z
  .object({
    analyte: z.string().trim().min(1, "Укажите показатель.").max(120),
    unit: z.string().trim().min(1, "Укажите единицу измерения.").max(40),
    method: z.string().trim().min(1, "Укажите методику измерения.").max(200),
  })
  .refine(
    ({ analyte, unit }) =>
      !["ph", "рн"].includes(analyte.toLowerCase()) ||
      unit.toLowerCase() === "ph",
    {
      message: "Для показателя pH укажите единицу pH.",
      path: ["unit"],
    },
  );

export const measurementSchema = measurementDefinitionSchema.safeExtend({
  value: z.number("Укажите числовое значение."),
  measuredAt: date,
  qualifier: z.enum(measurementQualifiers).optional(),
  notes,
});

const bishkekDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Bishkek",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function measurementDay(value: string): string {
  return /(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    ? bishkekDay.format(new Date(value))
    : value.slice(0, 10);
}

export function validateMeasurement(
  input: MeasurementInput,
  sample: Sample,
): MeasurementInput {
  const result = measurementSchema.safeParse(input);
  if (!result.success) {
    throw new WorkspaceError(
      "invalid",
      result.error.issues[0]?.message ?? "Проверьте результаты измерения.",
    );
  }
  if (
    measurementDay(result.data.measuredAt) < measurementDay(sample.sampledAt)
  ) {
    throw new WorkspaceError(
      "invalid",
      "Дата измерения должна быть не раньше даты отбора образца.",
    );
  }
  return {
    ...result.data,
    qualifier: result.data.qualifier ?? "equals",
    notes: result.data.notes?.trim() || undefined,
  };
}

const ring = z
  .tuple([longitude, latitude])
  .array()
  .min(4)
  .refine((positions) => {
    const start = positions[0];
    const end = positions.at(-1);
    return start?.[0] === end?.[0] && start?.[1] === end?.[1];
  }, "Границы поля должны образовывать замкнутый контур.");
const polygon = ring.array().min(1);
export const fieldBoundarySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Polygon"), coordinates: polygon }),
  z.object({
    type: z.literal("MultiPolygon"),
    coordinates: polygon.array().min(1),
  }),
]);

function coordinatesTogether(value: { latitude?: number; longitude?: number }) {
  return (value.latitude === undefined) === (value.longitude === undefined);
}

const requiredPair = {
  message: "Укажите широту и долготу вместе.",
  path: ["latitude"],
};
const coordinates = {
  latitude: latitude.optional(),
  longitude: longitude.optional(),
};

export const entitySchemas = {
  customers: z.object({
    name,
    company: text,
    category: text,
    phone: text,
    email,
    region: name,
    status: z.enum(customerStatuses),
    manager: text,
    lastContactAt: date.optional(),
    notes,
  }),
  farms: z
    .object({
      name,
      customerId: name,
      type: z.enum(farmTypes),
      owner: text,
      contactName: text,
      phone: text,
      email,
      region: name,
      district: text,
      village: text,
      address: text,
      ...coordinates,
      areaHa: nonnegative.optional(),
      crops: z.array(name).optional(),
      status: z.enum(farmStatuses),
      manager: text,
      notes,
    })
    .refine(coordinatesTogether, requiredPair),
  fields: z
    .object({
      name,
      code: name,
      farmId: name,
      areaHa: positive,
      region: name,
      district: text,
      crop: name,
      previousCrop: text,
      variety: text,
      sowingDate: date.optional(),
      irrigation: text,
      soilType: text,
      elevationM: z.number().optional(),
      ...coordinates,
      status: z.enum(fieldStatuses),
      agronomist: text,
      notes,
      boundary: fieldBoundarySchema.optional(),
    })
    .refine(coordinatesTogether, requiredPair),
  orders: z
    .object({
      code: name,
      customerId: name,
      farmId: name,
      fieldIds: z
        .array(name)
        .refine(
          (ids) => new Set(ids).size === ids.length,
          "Поле указано дважды.",
        ),
      items: z
        .array(
          z.object({
            name,
            quantity: positive.int().max(100000),
            unitPrice: nonnegative.max(1000000000),
          }),
        )
        .min(1, "Добавьте хотя бы одну услугу.")
        .max(100),
      discount: nonnegative,
      currency: z.literal("KGS"),
      status: z.enum(orderStatuses),
      paymentStatus: z.enum(paymentStatuses),
      dueDate: date.optional(),
      completedAt: date.optional(),
      sampleCount: nonnegative.int(),
      manager: text,
      assignee: text,
      notes,
    })
    .refine((order) => order.discount <= calculateOrderSubtotal(order.items), {
      message: "Скидка не может превышать стоимость заказа.",
      path: ["discount"],
    }),
  samples: z
    .object({
      code: name,
      farmId: name,
      fieldId: name,
      customerId: name,
      orderId: z
        .union([name, z.literal("")])
        .optional()
        .transform((value) => value || undefined),
      type: z.enum(sampleTypes),
      status: z.enum(sampleStatuses),
      sampledAt: date,
      receivedAt: date.optional(),
      ...coordinates,
      gpsAccuracyM: nonnegative.optional(),
      depthCm: nonnegative.optional(),
      method: text,
      crop: text,
      responsible: text,
      labTechnician: text,
      notes,
    })
    .refine(coordinatesTogether, requiredPair)
    .refine(
      (sample) =>
        !sample.receivedAt ||
        sample.receivedAt.slice(0, 10) >= sample.sampledAt.slice(0, 10),
      {
        message: "Поступление в лабораторию должно быть после отбора.",
        path: ["receivedAt"],
      },
    ),
};
