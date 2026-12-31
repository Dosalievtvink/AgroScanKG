import "server-only";
import type { PoolClient } from "pg";
import type { SampleType } from "@/domain";

export type MethodProfile = {
  id: string;
  analyte: string;
  unit: string;
  method: string;
  reference: string | null;
};

export async function activeMethodProfiles(
  db: PoolClient,
  organization: string,
  material: SampleType,
) {
  const { rows } = await db.query<MethodProfile>(
    `SELECT id,analyte,unit,method,reference FROM agroscan.lab_method_profiles
     WHERE organization_id=$1 AND material=$2 AND archived_at IS NULL ORDER BY analyte,method,unit,id`,
    [organization, material],
  );
  return rows;
}

export async function lockMethodProfile(
  db: PoolClient,
  organization: string,
  material: SampleType,
  id: string,
) {
  const {
    rows: [definition],
  } = await db.query<MethodProfile>(
    `SELECT id,analyte,unit,method,reference FROM agroscan.lab_method_profiles
     WHERE organization_id=$1 AND material=$2 AND id=$3 AND archived_at IS NULL FOR SHARE`,
    [organization, material, id],
  );
  return definition;
}
