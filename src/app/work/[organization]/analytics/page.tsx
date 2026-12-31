import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { fertilityFilters } from "@/domain/fertility-analytics";
import { WorkFertility } from "@/features/work/fertility";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";
import {
  fertilityPageSize,
  workFertilityLocations,
  workFertilityReport,
  workFertilitySeries,
} from "@/server/work-fertility";
import { workReportRole } from "@/server/work-reports";

export default async function WorkAnalytics({
  params,
  searchParams,
}: {
  params: Promise<{ organization: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireWorkSession();
  const [{ organization }, search] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(organization).success) notFound();
  const parsed = fertilityFilters.safeParse(search);
  const data = await withTransaction(async (db) => {
    if (!(await workReportRole(db, organization, user.id))) return null;
    if (!parsed.success)
      return { error: "Проверьте выбранные параметры и даты отбора." } as const;
    const filters = parsed.data;
    const { series, selected, secondary } = await workFertilitySeries(
      db,
      organization,
      filters,
    );
    const locations = await workFertilityLocations(db, organization);
    const report = selected
      ? await workFertilityReport(db, organization, filters, selected)
      : undefined;
    const comparison =
      selected && secondary
        ? {
            series: secondary,
            report: await workFertilityReport(
              db,
              organization,
              filters,
              secondary,
              { includeCharts: false },
            ),
          }
        : undefined;
    return { filters, series, selected, report, comparison, ...locations };
  });
  if (!data) notFound();
  const work = `/work/${organization}`;
  const base = `${work}/analytics`;
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={work}>Рабочие реестры</Link>
        <Link href={`${work}/gis`}>GIS-карта</Link>
      </header>
      {"error" in data ? (
        <section className={`panel ${styles.recordsPanel}`}>
          <h1>Аналитика плодородия</h1>
          <p role="alert">{data.error}</p>
          <Link href={base}>Сбросить фильтры</Link>
        </section>
      ) : (
        <WorkFertility
          key={JSON.stringify(data.filters)}
          base={base}
          pageSize={fertilityPageSize}
          {...data}
        />
      )}
    </main>
  );
}
