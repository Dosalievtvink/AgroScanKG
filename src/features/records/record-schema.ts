import {
  customerStatuses,
  farmStatuses,
  farmTypes,
  fieldStatuses,
  nextOrderStatuses,
  nextSampleStatuses,
  paymentStatuses,
  sampleTypes,
  type EntityInput,
  type EntityKind,
  type EntityMap,
  type OrderItem,
  type WorkspaceData,
} from "@/domain";
import { phrases, statusText, type Language } from "./labels";

export type RecordEntity = EntityMap[EntityKind];
export type Values = Record<string, string>;
type Relation = "customers" | "farms" | "fields" | "orders";

type Control = {
  key: keyof typeof phrases;
  type?:
    | "number"
    | "email"
    | "tel"
    | "date"
    | "datetime-local"
    | "textarea"
    | "multiple";
  required?: boolean;
  options?: readonly string[];
  relation?: Relation;
  min?: number;
  max?: number;
  step?: "any" | number;
};

function number(
  key: Control["key"],
  min = 0,
  max?: number,
  step: Control["step"] = "any",
): Control {
  return { key, type: "number", min, max, step };
}

function relation(
  key: Control["key"],
  target: Relation,
  required = true,
): Control {
  return { key, relation: target, required };
}

function plain(...keys: Control["key"][]): Control[] {
  return keys.map((key) => ({ key }));
}

function option(key: Control["key"], options: readonly string[]): Control {
  return { key, options, required: true };
}

const notes: Control = { key: "notes", type: "textarea" };
const region: Control = { key: "region", required: true };
const name: Control = { key: "name", required: true };
const code: Control = { key: "code", required: true };
const customer = relation("customerId", "customers");
const farm = relation("farmId", "farms");
const contact: Control[] = [
  { key: "phone", type: "tel" },
  { key: "email", type: "email" },
];
const coordinates = [
  number("latitude", -90, 90),
  number("longitude", -180, 180),
];

export function controls(kind: EntityKind, record?: RecordEntity): Control[] {
  switch (kind) {
    case "customers":
      return [
        name,
        ...plain("company", "category"),
        region,
        ...contact,
        ...plain("manager"),
        { key: "lastContactAt", type: "date" },
        option(
          "status",
          customerStatuses.filter((s) => s !== "archived"),
        ),
        notes,
      ];
    case "farms":
      return [
        name,
        customer,
        option("type", farmTypes),
        ...plain("owner", "contactName"),
        ...contact,
        region,
        ...plain("district", "village", "address"),
        number("areaHa"),
        ...plain("crops", "manager"),
        ...coordinates,
        option(
          "status",
          farmStatuses.filter((s) => s !== "archived"),
        ),
        notes,
      ];
    case "fields":
      return [
        name,
        code,
        farm,
        { ...number("areaHa", 0.01), required: true },
        region,
        ...plain("district"),
        { key: "crop", required: true },
        ...plain("previousCrop", "variety"),
        { key: "sowingDate", type: "date" },
        ...plain("irrigation", "soilType", "agronomist"),
        number("elevationM", -500),
        ...coordinates,
        option(
          "status",
          fieldStatuses.filter((s) => s !== "archived"),
        ),
        notes,
      ];
    case "orders": {
      const order = record && "items" in record ? record : undefined;
      const statuses = order
        ? [order.status, ...nextOrderStatuses(order.status)]
        : ["new", "awaiting-confirmation"];
      return [
        code,
        customer,
        farm,
        { ...relation("fieldIds", "fields", false), type: "multiple" },
        { ...number("sampleCount", 0, undefined, 1), required: true },
        { ...number("discount"), required: true },
        option("status", statuses),
        option("paymentStatus", paymentStatuses),
        { key: "dueDate", type: "date" },
        { key: "completedAt", type: "date" },
        ...plain("manager", "assignee"),
        notes,
      ];
    }
    case "samples": {
      const sample = record && "sampledAt" in record ? record : undefined;
      const statuses = sample
        ? [sample.status, ...nextSampleStatuses(sample.status)]
        : ["draft", "registered", "collected"];
      return [
        code,
        farm,
        relation("fieldId", "fields"),
        relation("orderId", "orders", false),
        option("type", sampleTypes),
        { key: "sampledAt", type: "datetime-local", required: true },
        { key: "receivedAt", type: "datetime-local" },
        ...coordinates,
        number("gpsAccuracyM"),
        number("depthCm"),
        ...plain("method", "crop", "responsible", "labTechnician"),
        option("status", statuses),
        notes,
      ];
    }
  }
}

function localDateTime(input: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Bishkek",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(input))
    .replace(" ", "T");
}

export function recordKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export function initialValues(kind: EntityKind, record?: RecordEntity): Values {
  if (!record) {
    const date = new Date();
    const prefix =
      kind === "fields" ? "FLD" : kind === "orders" ? "ORD" : "SMP";
    const local = localDateTime(date.toISOString());
    const stamp = local.slice(0, 10).replaceAll("-", "");
    const code = `${prefix}-${stamp}-${recordKey().slice(0, 8).toUpperCase()}`;
    return {
      code,
      status: {
        customers: "lead",
        farms: "active",
        fields: "new",
        orders: "new",
        samples: "registered",
      }[kind],
      type: kind === "farms" ? "family" : "soil",
      paymentStatus: "unpaid",
      discount: "0",
      sampleCount: "0",
      sampledAt: local,
    };
  }
  const original = record as unknown as Record<string, unknown>;
  const values = Object.fromEntries(
    controls(kind, record).map((control) => {
      const value = original[control.key];
      if (Array.isArray(value))
        return [
          control.key,
          value.join(control.type === "multiple" ? "|" : ", "),
        ];
      if (value == null) return [control.key, ""];
      if (control.type === "date")
        return [control.key, String(value).slice(0, 10)];
      if (control.type === "datetime-local")
        return [control.key, localDateTime(String(value))];
      return [control.key, String(value)];
    }),
  );
  if (kind === "samples" && "customerId" in record)
    values.customerId = record.customerId;
  return values;
}

export function recordName(record: RecordEntity) {
  return "name" in record ? record.name : record.code;
}

export function optionsFor(
  control: Control,
  data: WorkspaceData,
  values: Values,
  language: Language,
) {
  if (!control.relation)
    return (
      control.options?.map((value) => ({
        value,
        label: statusText(value, language),
      })) ?? []
    );
  const target = control.relation;
  const related = data[target] as RecordEntity[];
  return related
    .filter((record) => {
      if (
        record.archivedAt &&
        !values[control.key]?.split("|").includes(record.id)
      )
        return false;
      if (target === "farms" && "customerId" in record && values.customerId)
        return record.customerId === values.customerId;
      if (target === "fields" && "farmId" in record && values.farmId)
        return record.farmId === values.farmId;
      if (target === "orders" && "fieldIds" in record) {
        return (
          record.farmId === values.farmId &&
          record.customerId === values.customerId &&
          (!values.fieldId ||
            record.fieldIds.length === 0 ||
            record.fieldIds.includes(values.fieldId))
        );
      }
      return true;
    })
    .map((record) => ({ value: record.id, label: recordName(record) }));
}

export function changedValues(
  values: Values,
  key: Control["key"],
  value: string,
  kind: EntityKind,
  data: WorkspaceData,
) {
  const next = { ...values, [key]: value };
  if (key === "customerId")
    Object.assign(next, { farmId: "", fieldId: "", fieldIds: "", orderId: "" });
  if (key === "farmId") {
    Object.assign(next, { fieldId: "", fieldIds: "", orderId: "" });
    const farm = data.farms.find((entry) => entry.id === value);
    if (farm && kind === "fields" && !next.region) next.region = farm.region;
    if (kind === "samples")
      Object.assign(next, { customerId: farm?.customerId ?? "", crop: "" });
  }
  if (key === "fieldId") {
    const field = data.fields.find((entry) => entry.id === value);
    Object.assign(next, { orderId: "", crop: field?.crop ?? "" });
  }
  return next;
}

export type RecordChange = {
  [K in EntityKind]: { kind: K; input: EntityInput<K> };
}[EntityKind];

export function buildChange(
  kind: EntityKind,
  values: Values,
  items: OrderItem[],
  record?: RecordEntity,
): RecordChange {
  const required = (key: string) => values[key]?.trim() ?? "";
  const optional = (key: string) => required(key) || undefined;
  const numeric = (key: string) =>
    optional(key) ? Number(required(key)) : undefined;
  const dateTime = (key: "sampledAt" | "receivedAt") => {
    const value = optional(key);
    if (!value) return undefined;
    const previous = record && "sampledAt" in record ? record[key] : undefined;
    if (previous && localDateTime(previous) === value) return previous;
    const timestamp = value.length === 16 ? value + ":00" : value;
    return new Date(timestamp + "+06:00").toISOString();
  };
  const notes = optional("notes");
  const customerId = required("customerId");
  const farmId = required("farmId");
  const contact = { phone: optional("phone"), email: optional("email") };
  const position = {
    latitude: numeric("latitude"),
    longitude: numeric("longitude"),
  };
  const location = {
    region: required("region"),
    district: optional("district"),
  };

  switch (kind) {
    case "customers":
      return {
        kind,
        input: {
          name: required("name"),
          company: optional("company"),
          category: optional("category"),
          ...contact,
          region: location.region,
          status: required("status") as EntityInput<"customers">["status"],
          manager: optional("manager"),
          lastContactAt: optional("lastContactAt"),
          notes,
        },
      };
    case "farms":
      return {
        kind,
        input: {
          name: required("name"),
          customerId,
          type: required("type") as EntityInput<"farms">["type"],
          owner: optional("owner"),
          contactName: optional("contactName"),
          ...contact,
          ...location,
          village: optional("village"),
          address: optional("address"),
          ...position,
          areaHa: numeric("areaHa"),
          crops: optional("crops")
            ?.split(",")
            .map((entry) => entry.trim())
            .filter(Boolean),
          status: required("status") as EntityInput<"farms">["status"],
          manager: optional("manager"),
          notes,
        },
      };
    case "fields":
      return {
        kind,
        input: {
          name: required("name"),
          code: required("code"),
          farmId,
          areaHa: Number(required("areaHa")),
          ...location,
          ...position,
          crop: required("crop"),
          previousCrop: optional("previousCrop"),
          variety: optional("variety"),
          sowingDate: optional("sowingDate"),
          irrigation: optional("irrigation"),
          soilType: optional("soilType"),
          elevationM: numeric("elevationM"),
          status: required("status") as EntityInput<"fields">["status"],
          agronomist: optional("agronomist"),
          notes,
          boundary:
            record && "boundary" in record ? record.boundary : undefined,
        },
      };
    case "orders":
      return {
        kind,
        input: {
          code: required("code"),
          customerId,
          farmId,
          fieldIds: required("fieldIds").split("|").filter(Boolean),
          items,
          discount: Number(required("discount")),
          currency: "KGS",
          sampleCount: Number(required("sampleCount")),
          status: required("status") as EntityInput<"orders">["status"],
          paymentStatus: required(
            "paymentStatus",
          ) as EntityInput<"orders">["paymentStatus"],
          dueDate: optional("dueDate"),
          completedAt: optional("completedAt"),
          manager: optional("manager"),
          assignee: optional("assignee"),
          notes,
        },
      };
    case "samples":
      return {
        kind,
        input: {
          code: required("code"),
          customerId,
          farmId,
          fieldId: required("fieldId"),
          orderId: optional("orderId"),
          type: required("type") as EntityInput<"samples">["type"],
          status: required("status") as EntityInput<"samples">["status"],
          sampledAt: dateTime("sampledAt") ?? "",
          receivedAt: dateTime("receivedAt"),
          ...position,
          gpsAccuracyM: numeric("gpsAccuracyM"),
          depthCm: numeric("depthCm"),
          method: optional("method"),
          crop: optional("crop"),
          responsible: optional("responsible"),
          labTechnician: optional("labTechnician"),
          notes,
        },
      };
  }
}
