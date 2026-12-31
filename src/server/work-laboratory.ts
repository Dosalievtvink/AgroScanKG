import "server-only";
import type { PoolClient } from "pg";
import { can, type Role } from "@/domain";
import { workMembershipRole } from "./work-access";

export async function workLabRole(
  db: PoolClient,
  organization: string,
  subject: string,
): Promise<Role | null> {
  const role = await workMembershipRole(db, organization, subject);
  return role && can(role, "samples", "read") ? role : null;
}

const format = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Bishkek",
});

export function labDate(date: Date) {
  return format.format(date);
}

export const materialLabel = {
  soil: "Почва",
  water: "Вода",
  "plant-tissue": "Растительный материал",
};
