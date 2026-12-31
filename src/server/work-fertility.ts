import "server-only";
import type { PoolClient } from "pg";
import {
  encodeFertilitySeries,
  type FertilityFilters,
  type FertilityProjection,
  type FertilitySeries,
} from "@/domain/fertility-analytics";
import { currentWorkApproval } from "./work-approved-snapshots";

export const fertilityPageSize = 20;
const seriesColumns =
  "analyte text,unit text,method text,method_reference text";
const reportStats = `count(*)::integer AS samples,count(sample_mean)::integer AS sampled,
  COALESCE(sum(measured),0)::integer AS measured,COALESCE(sum(qualified),0)::integer AS qualified,
  min(sample_mean)::float8 AS minimum,max(sample_mean)::float8 AS maximum,avg(sample_mean)::float8 AS average,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY sample_mean::float8) AS median`;

export async function workFertilitySeries(
  db: PoolClient,
  organization: string,
  filters: FertilityFilters,
) {
  const { rows } = await db.query<Omit<FertilitySeries, "material">>(
    `SELECT DISTINCT m.analyte,m.unit,m.method,COALESCE(m.method_reference,'') AS reference
     FROM agroscan.samples s ${currentWorkApproval}
     CROSS JOIN LATERAL jsonb_to_recordset(q.measurement_snapshot) AS m(${seriesColumns})
     WHERE s.organization_id=$1 AND s.material=$2 AND s.control_kind IS NULL
       AND m.analyte IS NOT NULL AND m.unit IS NOT NULL AND m.method IS NOT NULL
     ORDER BY m.analyte,m.unit,m.method,reference`,
    [organization, filters.material],
  );
  const series = rows.map((row) => ({
    ...row,
    material: filters.material,
    key: encodeFertilitySeries({ ...row, material: filters.material }),
  }));
  const selected = filters.series
    ? series.find(({ key }) => key === filters.series)
    : series[0];
  const secondary = series.find(
    ({ key }) => key === filters.compareWith && key !== selected?.key,
  );
  return { series, selected, secondary };
}

export async function workFertilityLocations(
  db: PoolClient,
  organization: string,
) {
  const { rows } = await db.query<{
    id: string;
    code: string;
    name: string;
    farm_id: string;
    farm_name: string;
  }>(
    `SELECT f.id,f.code,f.name,a.id AS farm_id,a.name AS farm_name FROM agroscan.fields f
     JOIN agroscan.farms a ON a.organization_id=f.organization_id AND a.id=f.farm_id
     WHERE f.organization_id=$1 ORDER BY a.name,a.id,f.name,f.code,f.id`,
    [organization],
  );
  const farms = [
    ...new Map(
      rows.map(({ farm_id, farm_name }) => [
        farm_id,
        { id: farm_id, name: farm_name },
      ]),
    ).values(),
  ];
  return {
    farms,
    fields: rows.map(({ id, code, name, farm_id }) => ({
      id,
      code,
      name,
      farmId: farm_id,
    })),
  };
}

export async function workFertilityReport(
  db: PoolClient,
  organization: string,
  filters: FertilityFilters,
  series: FertilitySeries,
  { allGroups = false, includeCharts = true } = {},
) {
  const {
    rows: [data],
  } = await db.query<FertilityProjection>(
    `WITH per_sample AS MATERIALIZED (
       SELECT CASE $9::text WHEN 'farm' THEN f.farm_id::text WHEN 'year' THEN collection.year::text WHEN 'season' THEN season.key ELSE f.id::text END AS group_id,
         CASE $9 WHEN 'farm' THEN a.name WHEN 'year' THEN collection.year::text WHEN 'season' THEN season.key ELSE concat(f.name,' · ',f.code) END AS label,
         s.id, collected.day, season.year AS season_year, season.number AS season_number,
         records.sample_mean,records.measured,records.qualified
       FROM agroscan.samples s ${currentWorkApproval}
       JOIN agroscan.fields f ON f.organization_id=s.organization_id AND f.id=s.field_id
       JOIN agroscan.farms a ON a.organization_id=f.organization_id AND a.id=f.farm_id
       CROSS JOIN LATERAL (SELECT (s.collected_at AT TIME ZONE 'Asia/Bishkek')::date AS day) collected
       CROSS JOIN LATERAL (
         SELECT extract(year FROM collected.day)::integer AS year, extract(month FROM collected.day)::integer AS month
       ) collection
       CROSS JOIN LATERAL (
         SELECT collection.year+(collection.month=12)::integer AS year, (collection.month%12)/3+1 AS number,
           concat(collection.year+(collection.month=12)::integer,'-',(collection.month%12)/3+1) AS key
       ) season
       CROSS JOIN LATERAL (
         SELECT avg(m.value) FILTER (WHERE m.qualifier='equals') AS sample_mean,
           count(*) FILTER (WHERE m.qualifier='equals') AS measured,
           count(*) FILTER (WHERE m.qualifier IN ('less-than','greater-than')) AS qualified
         FROM jsonb_to_recordset(q.measurement_snapshot) AS m(${seriesColumns},value numeric,qualifier text)
         WHERE m.analyte=$6 AND m.unit=$7 AND m.method=$8 AND COALESCE(m.method_reference,'')=$10
       ) records
       WHERE s.organization_id=$1 AND s.material=$2 AND s.control_kind IS NULL
         AND ($3::uuid IS NULL OR f.farm_id=$3) AND ($4::uuid IS NULL OR f.id=$4)
         AND ($5::date IS NULL OR s.collected_at>=($5::date::timestamp AT TIME ZONE 'Asia/Bishkek'))
         AND ($11::date IS NULL OR s.collected_at<(($11::date+1)::timestamp AT TIME ZONE 'Asia/Bishkek'))
     ), comparisons AS (
       SELECT group_id,label,${reportStats} FROM per_sample GROUP BY group_id,label
     ), paged AS (
       SELECT * FROM comparisons ORDER BY label,group_id LIMIT $12::integer OFFSET $13::integer
     ), bounds AS (
       SELECT min(sample_mean) AS lo,max(sample_mean) AS hi FROM per_sample
     ), intervals AS (
       SELECT lo,hi,CASE WHEN lo IS NULL THEN 0 WHEN lo=hi THEN 1 ELSE 8 END AS bins FROM bounds
     ), distribution AS (
       SELECT CASE WHEN bins=1 THEN 1 ELSE least(bins,width_bucket(sample_mean,lo,hi,bins)) END AS bin,
         count(*)::integer AS samples
       FROM per_sample CROSS JOIN intervals WHERE sample_mean IS NOT NULL GROUP BY bin
     ), histogram AS (
       SELECT n.bin, (lo+(hi-lo)*(n.bin-1)/bins)::float8 AS lower,
         (lo+(hi-lo)*n.bin/bins)::float8 AS upper, COALESCE(d.samples,0) AS samples
       FROM intervals CROSS JOIN LATERAL generate_series(1,bins) AS n(bin) LEFT JOIN distribution d USING (bin)
     ), seasons AS (
       SELECT season_year AS year,season_number AS season,avg(sample_mean)::float8 AS average,count(sample_mean)::integer AS sampled
       FROM per_sample WHERE $14::boolean GROUP BY season_year,season_number
       ORDER BY season_year DESC,season_number DESC LIMIT 40
     ), points AS (
       SELECT id,to_char(day,'YYYY-MM-DD') AS date,sample_mean::float8 AS value
       FROM per_sample WHERE $14::boolean AND sample_mean IS NOT NULL
       ORDER BY day DESC,id LIMIT 200
     )
     SELECT (SELECT row_to_json(summary) FROM (SELECT ${reportStats} FROM per_sample) summary) AS summary,
       (SELECT count(*)::integer FROM comparisons) AS groups,
       COALESCE((SELECT json_agg(paged ORDER BY label,group_id) FROM paged),'[]'::json) AS comparisons,
       COALESCE((SELECT json_agg(histogram ORDER BY bin) FROM histogram WHERE $14::boolean),'[]'::json) AS histogram,
       COALESCE((SELECT json_agg(seasons ORDER BY year,season) FROM seasons),'[]'::json) AS seasons,
       COALESCE((SELECT json_agg(points ORDER BY date,id) FROM points),'[]'::json) AS points`,
    [
      organization,
      filters.material,
      filters.farm || null,
      filters.field || null,
      filters.from || null,
      series.analyte,
      series.unit,
      series.method,
      filters.group,
      series.reference,
      filters.to || null,
      allGroups ? null : fertilityPageSize,
      allGroups ? 0 : (filters.page - 1) * fertilityPageSize,
      includeCharts,
    ],
  );
  return data;
}
