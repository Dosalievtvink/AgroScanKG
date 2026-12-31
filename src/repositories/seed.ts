import {
  organizations,
  type EntityKind,
  type FieldBoundary,
  type RecordMetadata,
  type WorkspaceData,
} from "../domain";
import { fieldBoundarySchema } from "../domain/validation";
import { area } from "@turf/area";
import chuyBoundaries from "./chuy-fields.geojson.json";

const day = 86_400_000;
const referenceDate = Date.UTC(2026, 11, 6, 9);
const crops = [
  "Пшеница",
  "Ячмень",
  "Кукуруза",
  "Картофель",
  "Люцерна",
  "Сахарная свёкла",
  "Подсолнечник",
  "Овощные культуры",
  "Плодовые культуры",
];
const sites = [
  {
    latitude: 42.81,
    longitude: 74.51,
    district: "Сокулукский район",
    names: ["Ала-Тоо", "Береке", "Ак-Булак", "Көк-Жар", "Жер-Дан"],
  },
  {
    latitude: 40.56,
    longitude: 72.87,
    district: "Кара-Суйский район",
    names: ["Курманжан", "Жаңы-Талаа", "Кызыл-Дан", "Агро-Ош", "Жашыл-Бак"],
  },
  {
    latitude: 42.52,
    longitude: 77.42,
    district: "Иссык-Кульский район",
    names: ["Көл-Багы", "Тоң-Дан", "Карагай", "Ак-Көл", "Ай-Талаа"],
  },
];

function dateOffset(days: number): string {
  return new Date(referenceDate + days * day).toISOString();
}

function metadata(
  kind: string,
  index: number,
  organizationId: string,
  offset: number,
): RecordMetadata {
  return {
    id: `${kind}-${index + 1}`,
    organizationId,
    createdAt: dateOffset(offset - 2),
    updatedAt: dateOffset(offset),
  };
}

function makeBoundary(longitude: number, latitude: number): FieldBoundary {
  return {
    type: "Polygon",
    coordinates: [
      [
        [longitude - 0.003, latitude - 0.002],
        [longitude + 0.0032, latitude - 0.0018],
        [longitude + 0.0026, latitude + 0.0022],
        [longitude - 0.0035, latitude + 0.0014],
        [longitude - 0.003, latitude - 0.002],
      ],
    ],
  };
}

export function emptyWorkspace(): WorkspaceData {
  return { customers: [], farms: [], fields: [], orders: [], samples: [] };
}

export function legacySeedWorkspace(): WorkspaceData {
  const data = emptyWorkspace();
  organizations.forEach((organization, tenant) => {
    const site = sites[tenant];
    const customers: WorkspaceData["customers"] = Array.from(
      { length: 10 },
      (_, index) => ({
        ...metadata(
          "customer",
          tenant * 10 + index,
          organization.id,
          -index - 20,
        ),
        name:
          index < 5
            ? `Клиент «${site.names[index]}»`
            : `Клиент ДЕМО-${tenant + 1}${index + 1}`,
        company: index < 5 ? site.names[index] : undefined,
        category: index % 2 ? "Кооператив" : "Фермерское хозяйство",
        email: `customer-${tenant * 10 + index + 1}@example.invalid`,
        region: organization.region,
        status: index < 6 ? "active" : index < 8 ? "prospect" : "lead",
      }),
    );
    const farms: WorkspaceData["farms"] = site.names.map((name, index) => ({
      ...metadata("farm", tenant * 5 + index, organization.id, -index - 30),
      name,
      customerId: customers[index].id,
      type: index % 2 ? "cooperative" : "family",
      region: organization.region,
      district: site.district,
      areaHa: 120 + index * 25,
      crops: [crops[index], crops[index + 1]],
      status: index === 4 ? "inactive" : "active",
      notes: "Синтетическое хозяйство для демонстрации платформы.",
    }));
    const fields: WorkspaceData["fields"] = Array.from(
      { length: 14 },
      (_, index) => {
        const longitude = site.longitude + (index % 5) * 0.012;
        const latitude = site.latitude + Math.floor(index / 5) * 0.009;
        return {
          ...metadata(
            "field",
            tenant * 14 + index,
            organization.id,
            -index - 12,
          ),
          name: [
            `Северное поле ${index + 1}`,
            `Восточный участок ${index + 1}`,
            `Долинное поле ${index + 1}`,
          ][index % 3],
          code: `FLD-${tenant + 1}-${String(index + 1).padStart(3, "0")}`,
          farmId: farms[index % farms.length].id,
          areaHa: (180 + index * 37) / 10,
          region: organization.region,
          district: site.district,
          crop: crops[(index + tenant) % crops.length],
          previousCrop: crops[(index + 2 + tenant) % crops.length],
          latitude,
          longitude,
          boundary: makeBoundary(longitude, latitude),
          status:
            index % 4 === 0
              ? "new"
              : index % 4 === 1
                ? "scheduled"
                : "surveyed",
          notes: "Синтетические границы, показанные для демонстрации.",
        };
      },
    );
    const orderStages = [
      "laboratory-processing",
      "field-survey",
      "quality-review",
      "ready",
      "confirmed",
      "delivered",
      "new",
      "awaiting-confirmation",
    ] as const;
    const orders: WorkspaceData["orders"] = Array.from(
      { length: 18 },
      (_, index) => {
        const field = fields[index % fields.length];
        const farm = farms[(index % fields.length) % farms.length];
        const status = orderStages[index % orderStages.length];
        const sampleCount = index < 14 ? 3 : 2;
        return {
          ...metadata("order", tenant * 18 + index, organization.id, -index),
          code: `AGS-${tenant + 1}-${String(index + 1).padStart(4, "0")}`,
          farmId: farm.id,
          customerId: farm.customerId,
          fieldIds: [field.id],
          items: [
            { name: "Полевое обследование", quantity: 1, unitPrice: 3500 },
            {
              name: "Агрохимический анализ",
              quantity: sampleCount,
              unitPrice: 1200,
            },
          ],
          discount: index % 4 === 0 ? 500 : 0,
          currency: "KGS",
          status,
          paymentStatus:
            status === "delivered"
              ? "paid"
              : index % 3 === 1
                ? "partially-paid"
                : "unpaid",
          dueDate: dateOffset(12 - index),
          completedAt: status === "delivered" ? dateOffset(-index) : undefined,
          sampleCount,
        };
      },
    );
    const stages = [
      "registered",
      "collected",
      "in-transit",
      "received",
      "in-preparation",
      "in-analysis",
      "quality-review",
    ] as const;
    const types = ["soil", "soil", "soil", "water", "plant-tissue"] as const;
    const samples: WorkspaceData["samples"] = Array.from(
      { length: 50 },
      (_, index) => {
        const order = orders[index % orders.length];
        const field = fields[(index % orders.length) % fields.length];
        const statusIndex = index % stages.length;
        const status = stages[statusIndex];
        const type = types[index % types.length];
        const sampleDay = Math.max(
          -Math.floor(index / 3) - 1,
          -(index % orders.length) - 1,
        );
        const sampledAt = dateOffset(sampleDay);
        return {
          ...metadata(
            "sample",
            tenant * 50 + index,
            organization.id,
            sampleDay + 1,
          ),
          code: `LAB-${tenant + 1}-${String(index + 1).padStart(4, "0")}`,
          type,
          status,
          sampledAt,
          receivedAt: statusIndex >= 3 ? sampledAt : undefined,
          latitude:
            field.latitude !== undefined
              ? field.latitude + (index % 3) * 0.0003
              : undefined,
          longitude:
            field.longitude !== undefined
              ? field.longitude + (index % 4) * 0.0002
              : undefined,
          gpsAccuracyM: 4 + (index % 4),
          depthCm: type === "soil" ? 20 : undefined,
          method: type === "soil" ? "Объединённая проба" : "Точечная проба",
          crop: field.crop,
          farmId: order.farmId,
          customerId: order.customerId,
          orderId: order.id,
          fieldId: field.id,
          statusHistory: stages.slice(0, statusIndex + 1).map((stage) => ({
            status: stage,
            at: sampledAt,
            role: "organization-admin",
          })),
        };
      },
    );
    const batches: WorkspaceData = {
      customers,
      farms,
      fields,
      orders,
      samples,
    };
    for (const kind of Object.keys(batches) as EntityKind[]) {
      addSeedBatch(data, batches, kind);
    }
  });
  return data;
}

export function seedWorkspace(): WorkspaceData {
  const data = legacySeedWorkspace();
  const geography = new Map(
    chuyBoundaries.features.map((feature) => [feature.id, feature]),
  );
  for (const field of data.fields) {
    const feature = geography.get(field.id);
    field.boundary = feature
      ? fieldBoundarySchema.parse(feature.geometry)
      : undefined;
    field.longitude = feature?.properties.center[0];
    field.latitude = feature?.properties.center[1];
    field.notes = feature
      ? "Контур FTW 2025. Культура, хозяйство и лабораторные данные демонстрационные."
      : "География демонстрационного поля не проверена.";
    if (field.boundary) {
      field.areaHa = Number((area(field.boundary) / 10_000).toFixed(3));
      if (field.crop === "Плодовые культуры") field.crop = "Пшеница";
    }
  }
  const fields = new Map(data.fields.map((field) => [field.id, field]));
  const counts = new Map<string, number>();
  for (const sample of data.samples) {
    const field = fields.get(sample.fieldId);
    const feature = geography.get(sample.fieldId);
    const index = counts.get(sample.fieldId) ?? 0;
    const position =
      sample.type === "water"
        ? undefined
        : feature?.properties.samplingPoints[index];
    sample.longitude = position?.[0];
    sample.latitude = position?.[1];
    sample.gpsAccuracyM = undefined;
    if (position) counts.set(sample.fieldId, index + 1);
    if (field) sample.crop = field.crop;
  }
  return data;
}

function addSeedBatch<K extends EntityKind>(
  data: WorkspaceData,
  batches: WorkspaceData,
  kind: K,
) {
  data[kind].push(...batches[kind]);
}
