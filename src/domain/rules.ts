import { can, type EntityAction } from "./permissions";
import { nextOrderStatuses, nextSampleStatuses } from "./workflow";
import {
  organizations,
  type Customer,
  type EntityKind,
  type EntityMap,
  type Farm,
  type Field,
  type Order,
  type RecordMetadata,
  type Sample,
  type Scope,
  type WorkspaceData,
} from "./types";

export class WorkspaceError extends Error {
  constructor(
    readonly code:
      "forbidden" | "not-found" | "invalid" | "duplicate" | "conflict",
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceError";
  }
}

export function authorize(
  scope: Scope,
  kind?: EntityKind,
  action: EntityAction = "read",
) {
  const organizationExists = organizations.some(
    ({ id }) => scope.organizationId === id,
  );
  if (!organizationExists || (kind && !can(scope.role, kind, action))) {
    throw new WorkspaceError(
      "forbidden",
      "У текущей роли нет доступа к операции.",
    );
  }
}

function getParent<T extends RecordMetadata>(
  parents: readonly T[],
  id: string,
  previousId: string | undefined,
  label: string,
): T {
  const parent = parents.find((record) => record.id === id);
  if (!parent || (parent.archivedAt && id !== previousId)) {
    throw new WorkspaceError(
      "invalid",
      `Проверьте выбранный объект: ${label}.`,
    );
  }
  return parent;
}

function conflict(message: string): never {
  throw new WorkspaceError("conflict", message);
}

function invalid(message: string): never {
  throw new WorkspaceError("invalid", message);
}

function validateFarm(data: WorkspaceData, farm: Farm, previous?: Farm) {
  getParent(data.customers, farm.customerId, previous?.customerId, "клиент");
  const customerChanged = previous && farm.customerId !== previous.customerId;
  if (
    customerChanged &&
    (data.orders.some((order) => order.farmId === farm.id) ||
      data.samples.some((sample) => sample.farmId === farm.id))
  ) {
    conflict(
      "Хозяйство связано с заказами или образцами. Смена клиента нарушит их связь.",
    );
  }
}

function validateField(data: WorkspaceData, field: Field, previous?: Field) {
  getParent(data.farms, field.farmId, previous?.farmId, "хозяйство");
  const farmChanged = previous && field.farmId !== previous.farmId;
  if (
    farmChanged &&
    (data.orders.some((order) => order.fieldIds.includes(field.id)) ||
      data.samples.some((sample) => sample.fieldId === field.id))
  ) {
    conflict(
      "Поле связано с заказами или образцами. Смена хозяйства нарушит их связь.",
    );
  }
}

function validateOrder(data: WorkspaceData, order: Order, previous?: Order) {
  const farm = getParent(
    data.farms,
    order.farmId,
    previous?.farmId,
    "хозяйство",
  );
  getParent(data.customers, order.customerId, previous?.customerId, "клиент");
  if (farm.customerId !== order.customerId) {
    invalid("Выберите хозяйство указанного клиента.");
  }
  for (const fieldId of order.fieldIds) {
    const field = getParent(
      data.fields,
      fieldId,
      previous?.fieldIds.includes(fieldId) ? fieldId : undefined,
      "поле",
    );
    if (field.farmId !== order.farmId) {
      invalid("Все поля заказа должны принадлежать выбранному хозяйству.");
    }
  }
  if (
    data.samples.some(
      (sample) =>
        sample.orderId === order.id &&
        (sample.customerId !== order.customerId ||
          sample.farmId !== order.farmId ||
          (order.fieldIds.length > 0 &&
            !order.fieldIds.includes(sample.fieldId))),
    )
  ) {
    conflict(
      "Поля, клиент и хозяйство заказа должны соответствовать связанным образцам.",
    );
  }
  if (!previous && !["new", "awaiting-confirmation"].includes(order.status)) {
    invalid(
      "Новый заказ должен иметь статус «Новый» или «Ожидает подтверждения».",
    );
  }
  if (
    previous &&
    order.status !== previous.status &&
    !nextOrderStatuses(previous.status).includes(order.status)
  ) {
    invalid("Переход к выбранному статусу заказа недоступен.");
  }
}

function validateSample(
  data: WorkspaceData,
  sample: Sample,
  scope: Scope,
  previous?: Sample,
) {
  const farm = getParent(
    data.farms,
    sample.farmId,
    previous?.farmId,
    "хозяйство",
  );
  const field = getParent(
    data.fields,
    sample.fieldId,
    previous?.fieldId,
    "поле",
  );
  getParent(data.customers, sample.customerId, previous?.customerId, "клиент");
  if (field.farmId !== sample.farmId || farm.customerId !== sample.customerId) {
    invalid("Поле, хозяйство и клиент образца должны быть связаны.");
  }
  if (sample.orderId) {
    const order = getParent(
      data.orders,
      sample.orderId,
      previous?.orderId,
      "заказ",
    );
    if (
      order.farmId !== sample.farmId ||
      order.customerId !== sample.customerId ||
      (order.fieldIds.length > 0 && !order.fieldIds.includes(sample.fieldId))
    ) {
      invalid(
        "Поле, хозяйство и клиент образца должны соответствовать заказу.",
      );
    }
  }
  if (
    !previous &&
    !["draft", "registered", "collected"].includes(sample.status)
  ) {
    invalid(
      "Новый образец можно сохранить как черновик, зарегистрированный или отобранный.",
    );
  }
  if (
    previous &&
    sample.status !== previous.status &&
    sample.status !== "archived" &&
    !nextSampleStatuses(previous.status).includes(sample.status)
  ) {
    invalid("Переход к выбранному статусу образца недоступен.");
  }
  const fieldStatuses = ["draft", "registered", "collected", "in-transit"];
  if (
    scope.role === "field-specialist" &&
    (!fieldStatuses.includes(sample.status) ||
      (previous && !fieldStatuses.includes(previous.status)))
  ) {
    throw new WorkspaceError(
      "forbidden",
      "Изменить образец после передачи может лаборатория.",
    );
  }
}

export function validateRelations<K extends EntityKind>(
  data: WorkspaceData,
  scope: Scope,
  kind: K,
  record: EntityMap[K],
  previous?: EntityMap[K],
) {
  if ("status" in record && record.status === "archived") {
    if (!previous) invalid("Создайте объект в активном статусе.");
    authorize(scope, kind, "remove");
  }
  if (
    "code" in record &&
    data[kind].some(
      (item) =>
        "code" in item &&
        item.id !== record.id &&
        item.code.toLowerCase() === record.code.toLowerCase(),
    )
  ) {
    throw new WorkspaceError(
      "duplicate",
      "Такой код уже используется в этой организации.",
    );
  }
  if (kind === "farms")
    validateFarm(data, record as Farm, previous as Farm | undefined);
  if (kind === "fields")
    validateField(data, record as Field, previous as Field | undefined);
  if (kind === "orders")
    validateOrder(data, record as Order, previous as Order | undefined);
  if (kind === "samples")
    validateSample(
      data,
      record as Sample,
      scope,
      previous as Sample | undefined,
    );
}

export function applyReadScope(
  data: WorkspaceData,
  scope: Scope,
): WorkspaceData {
  if (scope.role === "farmer") {
    const owned = <T extends Customer | Farm | Order | Sample>(record: T) =>
      ("customerId" in record ? record.customerId : record.id) ===
      scope.customerId;
    const farms = data.farms.filter(owned);
    const farmIds = new Set(farms.map((farm) => farm.id));
    return {
      customers: [],
      farms,
      fields: data.fields.filter((field) => farmIds.has(field.farmId)),
      orders: data.orders.filter(owned),
      samples: data.samples.filter(owned),
    };
  }
  return {
    customers: can(scope.role, "customers", "read") ? data.customers : [],
    farms: can(scope.role, "farms", "read") ? data.farms : [],
    fields: can(scope.role, "fields", "read") ? data.fields : [],
    orders: can(scope.role, "orders", "read") ? data.orders : [],
    samples: can(scope.role, "samples", "read") ? data.samples : [],
  };
}
