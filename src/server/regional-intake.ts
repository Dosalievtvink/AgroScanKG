import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { findVillage } from "@/features/regions/catalog";
export const intakeInput = z
  .object({
    id: z.uuid(),
    region: z.string(),
    district: z.string(),
    village: z.string(),
    name: z.string().trim().max(120),
    crop: z.string().trim().min(1).max(100),
    previous: z.string().trim().max(100).optional(),
    next: z.string().trim().max(100).optional(),
    contact: z.string().trim().max(120).optional(),
    dates: z.string().trim().max(150).optional(),
    comment: z.string().trim().max(500).optional(),
    consent: z.literal("on").optional(),
    area: z.coerce.number().positive().max(1000000),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d ()-]{7,24}$/)
      .refine((v) => v.replace(/\D/g, "").length >= 7 && v.replace(/\D/g, "").length <= 15),
    lat: z.union([z.literal(""), z.coerce.number().min(39).max(43.5)]),
    lon: z.union([z.literal(""), z.coerce.number().min(69).max(80.5)]),
  })
  .refine((v) => !!v.lat === !!v.lon);
export async function registerPlot(
  db: PoolClient,
  user: { id: string; name: string },
  input: z.infer<typeof intakeInput>,
) {
  const village = findVillage(input.region, input.district, input.village);
  if (!village) throw new Error("Invalid village");
  const {
    rows: [org],
  } = await db.query<{ id: string }>(
    "SELECT id FROM agroscan.organizations WHERE public_intake FOR SHARE",
  );
  if (!org) throw new Error("Receiving organization unavailable");
  // Serialize first-time farm creation and repeated submissions by the same account.
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    org.id + user.id,
  ]);
  const existing = await db.query(
    "SELECT subject FROM agroscan.analysis_requests WHERE organization_id=$1 AND field_id=$2",
    [org.id, input.id],
  );
  if (existing.rowCount) {
    if (existing.rows[0].subject !== user.id)
      throw new Error("Request conflict");
    return;
  }
  const owner = await db.query<{ farm_id: string }>(
    "SELECT farm_id FROM agroscan.intake_clients WHERE organization_id=$1 AND subject=$2",
    [org.id, user.id],
  );
  let farm = owner.rows[0]?.farm_id;
  if (!farm) {
    const customer = randomUUID();
    farm = randomUUID();
    await db.query(
      "INSERT INTO agroscan.customers(organization_id,id,name) VALUES ($1,$2,$3)",
      [org.id, customer, user.name],
    );
    await db.query(
      "INSERT INTO agroscan.farms(organization_id,id,customer_id,name) VALUES ($1,$2,$3,$4)",
      [org.id, farm, customer, user.name],
    );
    await db.query(
      "INSERT INTO agroscan.intake_clients(organization_id,subject,farm_id) VALUES ($1,$2,$3)",
      [org.id, user.id, farm],
    );
  }
  await db.query(
    "INSERT INTO agroscan.fields(organization_id,id,farm_id,code,name,area_ha) VALUES ($1,$2,$3,$4,$5,$6)",
    [
      org.id,
      input.id,
      farm,
      "REG-" + input.id,
      input.name || village[1] + " · " + input.crop.slice(0, 50),
      input.area,
    ],
  );
  await db.query(
    `INSERT INTO agroscan.analysis_requests(organization_id,field_id,subject,region,district,village_id,village_name,phone,location,details)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,ST_SetSRID(ST_MakePoint($9,$10),4326),$11)`,
    [
      org.id,
      input.id,
      user.id,
      input.region,
      input.district,
      village[0],
      village[1],
      input.phone,
      input.lon || null,
      input.lat || null,
      {
        crop: input.crop,
        previous: input.previous,
        next: input.next,
        contact: input.contact,
        dates: input.dates,
        comment: input.comment,
        consent: !!input.consent,
      },
    ],
  );
}
export async function dispatchQueue(db: PoolClient, organization: string) {
  return (
    await db.query<{ region: string; count: number }>(
      `SELECT r.region, count(*)::int AS count
 FROM agroscan.analysis_requests r WHERE r.organization_id=$1 AND r.cancellation IS NULL AND NOT EXISTS
 (SELECT 1 FROM agroscan.samples s WHERE s.organization_id=r.organization_id AND s.field_id=r.field_id AND s.control_kind IS NULL AND s.status<>'rejected')
 GROUP BY r.region ORDER BY count(*) DESC,min(r.created_at),r.region`,
      [organization],
    )
  ).rows;
}
