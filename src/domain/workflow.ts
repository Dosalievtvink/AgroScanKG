import type { OrderItem, OrderStatus, SampleStatus } from "./types";

const sampleTransitions: Record<SampleStatus, readonly SampleStatus[]> = {
  draft: ["registered"],
  registered: ["collected"],
  collected: ["in-transit", "received"],
  "in-transit": ["received"],
  received: ["in-preparation"],
  "in-preparation": ["in-analysis"],
  "in-analysis": ["quality-review"],
  // The quality review repository owns approval, return and rejection.
  "quality-review": [],
  approved: [],
  "report-generated": [],
  delivered: [],
  rejected: ["in-preparation"],
  archived: [],
};

const orderTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ["awaiting-confirmation", "confirmed", "cancelled"],
  "awaiting-confirmation": ["confirmed", "cancelled"],
  confirmed: ["field-survey", "laboratory-processing", "cancelled"],
  "field-survey": ["laboratory-processing", "cancelled"],
  "laboratory-processing": ["quality-review", "cancelled"],
  "quality-review": [
    "laboratory-processing",
    "report-preparation",
    "cancelled",
  ],
  "report-preparation": ["ready", "cancelled"],
  ready: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

export function nextSampleStatuses(
  status: SampleStatus,
): readonly SampleStatus[] {
  return sampleTransitions[status];
}

export function nextOrderStatuses(status: OrderStatus): readonly OrderStatus[] {
  return orderTransitions[status];
}

export function calculateOrderSubtotal(items: readonly OrderItem[]): number {
  return (
    items.reduce(
      (total, item) => total + Math.round(item.unitPrice * 100) * item.quantity,
      0,
    ) / 100
  );
}

export function calculateOrderTotal(
  items: readonly OrderItem[],
  discount: number,
): number {
  return (
    Math.max(
      0,
      Math.round(calculateOrderSubtotal(items) * 100) -
        Math.round(discount * 100),
    ) / 100
  );
}
