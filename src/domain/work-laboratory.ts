import { z } from "zod";
import { canWriteMeasurements } from "./permissions";
import type { Role } from "./types";

export function workDateTime(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const date = new Date(value + ":00+06:00");
  if (!Number.isFinite(date.getTime())) return null;
  const local = new Date(date.getTime() + 6 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 16) === value ? date : null;
}

export const workTime = z.string().transform((value, ctx) => {
  const date = workDateTime(value);
  if (!date) {
    ctx.addIssue({
      code: "custom",
      message: "Укажите корректные дату и время.",
    });
    return z.NEVER;
  }
  return date;
});

export function canReceiveWorkSample(role: Role) {
  return canWriteMeasurements(role, "received");
}
