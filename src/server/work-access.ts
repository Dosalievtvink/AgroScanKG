import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { PoolClient } from "pg";
import { roles, type Role } from "@/domain";
import { workAuth, workAuthEnabled } from "./auth";
import { postgres } from "./database";

export type Membership = { id: string; name: string; role: Role };
const membershipSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  role: z.enum(roles),
});
const workRoleSchema = z.enum(roles);

export async function workMembershipRole(
  db: PoolClient,
  organization: string,
  subject: string,
): Promise<Role | null> {
  const { rows } = await db.query(
    "SELECT role FROM agroscan.memberships WHERE organization_id=$1 AND identity_subject=$2 FOR SHARE",
    [organization, subject],
  );
  const result = workRoleSchema.safeParse(rows[0]?.role);
  return result.success && result.data !== "farmer" && result.data !== "field-specialist" ? result.data : null;
}

export async function currentWorkSession() {
  const requestHeaders = await headers();
  if (!workAuthEnabled()) return null;
  return workAuth().api.getSession({ headers: requestHeaders });
}

export async function requireWorkSession() {
  const session = await currentWorkSession();
  if (!session) redirect("/work/login");
  return session;
}

export async function listMemberships(subject: string) {
  const { rows } = await postgres().query(
    `SELECT o.id, o.name, m.role
       FROM agroscan.memberships m
       JOIN agroscan.organizations o ON o.id = m.organization_id
       WHERE m.identity_subject = $1 ORDER BY o.name, o.id`,
    [subject],
  );
  return membershipSchema.array().parse(rows);
}
