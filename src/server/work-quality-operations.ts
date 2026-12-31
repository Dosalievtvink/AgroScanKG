import "server-only";
import type { PoolClient } from "pg";
import type { WorkInstrumentEvent } from "@/domain/work-quality";

export type LabInstrument = {
  id: string;
  code: string;
  name: string;
  serial_number: string | null;
};
export type LabInstrumentEvent = {
  id: string;
  code: string;
  kind: WorkInstrumentEvent;
  outcome: "pass" | "fail" | null;
  performed_at: Date;
  details: string;
  actor_name: string;
};
export type MethodDeviation = {
  id: string;
  details: string;
  created_at: Date;
  creator_name: string;
  resolved_at: Date | null;
  resolver_name: string | null;
  resolution: string | null;
};

export async function workInstruments(db: PoolClient, organization: string) {
  const { rows } = await db.query<LabInstrument>(
    `SELECT id,code,name,serial_number FROM agroscan.lab_instruments
     WHERE organization_id=$1 ORDER BY code,id`,
    [organization],
  );
  return rows;
}

export async function workInstrumentHistory(
  db: PoolClient,
  organization: string,
  offset: number,
  limit: number,
) {
  const { rows } = await db.query<LabInstrumentEvent>(
    `SELECT e.id,i.code,e.kind,e.outcome,e.performed_at,e.details,e.actor_name
     FROM agroscan.lab_instrument_events e JOIN agroscan.lab_instruments i
     ON i.organization_id=e.organization_id AND i.id=e.instrument_id
     WHERE e.organization_id=$1 ORDER BY e.performed_at DESC,e.id LIMIT $2 OFFSET $3`,
    [organization, limit, offset],
  );
  return rows;
}

export async function workDeviations(
  db: PoolClient,
  organization: string,
  sample: string,
) {
  const { rows } = await db.query<MethodDeviation>(
    `SELECT id,details,created_at,creator_name,resolved_at,resolver_name,resolution
     FROM agroscan.lab_method_deviations WHERE organization_id=$1 AND sample_id=$2
     ORDER BY resolved_at IS NOT NULL,created_at DESC,id`,
    [organization, sample],
  );
  return rows;
}

export async function workCheckState(
  db: PoolClient,
  organization: string,
  sample: string,
) {
  const {
    rows: [state],
  } = await db.query<{ checked: boolean; has_deviation: boolean }>(
    `WITH latest AS (
       SELECT decision,created_at FROM agroscan.quality_decisions WHERE organization_id=$1 AND sample_id=$2
       ORDER BY created_at DESC,id DESC LIMIT 1
     )
     SELECT EXISTS (SELECT 1 FROM latest WHERE decision='check' AND NOT EXISTS (
       SELECT 1 FROM agroscan.lab_method_deviations d WHERE d.organization_id=$1 AND d.sample_id=$2
       AND (d.created_at > latest.created_at OR d.resolved_at > latest.created_at)
     )) AS checked,
     EXISTS (SELECT 1 FROM agroscan.lab_method_deviations WHERE organization_id=$1 AND sample_id=$2
       AND resolved_at IS NULL) AS has_deviation`,
    [organization, sample],
  );
  return state;
}

export async function workReplicateComparisons(
  db: PoolClient,
  organization: string,
  sample: string,
) {
  const { rows } = await db.query<{
    analyte: string;
    unit: string;
    method: string;
    count: number;
    lowest: string;
    highest: string;
    spread: string;
  }>(
    `SELECT analyte,unit,method,count(*)::integer AS count,min(value)::text AS lowest,
       max(value)::text AS highest,(max(value)-min(value))::text AS spread
     FROM agroscan.measurements WHERE organization_id=$1 AND sample_id=$2
       AND withdrawn_at IS NULL AND qualifier='equals'
     GROUP BY analyte,unit,method HAVING count(*) > 1 ORDER BY analyte,unit,method`,
    [organization, sample],
  );
  return rows;
}
