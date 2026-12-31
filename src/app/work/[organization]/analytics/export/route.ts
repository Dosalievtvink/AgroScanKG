import { z } from "zod";
import {
  fertilityFilters,
  decodeFertilitySeries,
  fertilitySeasonLabel,
  missingSampleFraction,
} from "@/domain/fertility-analytics";
import { serializeReportCsv } from "@/features/reports/download";
import { withTransaction } from "@/server/database";
import { currentWorkSession } from "@/server/work-access";
import { workFertilityReport } from "@/server/work-fertility";
import { materialLabel } from "@/server/work-laboratory";
import { workReportRole } from "@/server/work-reports";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ organization: string }> },
) {
  const session = await currentWorkSession();
  if (!session) return new Response(null, { status: 401 });
  const { organization } = await params;
  if (!z.uuid().safeParse(organization).success)
    return new Response(null, { status: 404 });
  const parsed = fertilityFilters.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) return new Response(null, { status: 400 });
  const filters = parsed.data;
  const series = decodeFertilitySeries(filters.series);
  if (!series || series.material !== filters.material)
    return new Response(null, { status: 400 });
  const secondary =
    filters.compareWith && filters.compareWith !== filters.series
      ? decodeFertilitySeries(filters.compareWith)
      : undefined;
  if (
    secondary === null ||
    (secondary && secondary.material !== filters.material)
  )
    return new Response(null, { status: 400 });
  const data = await withTransaction(async (db) => {
    if (!(await workReportRole(db, organization, session.user.id))) return null;
    const options = { allGroups: true, includeCharts: false };
    const reports = [
      {
        series,
        data: await workFertilityReport(
          db,
          organization,
          filters,
          series,
          options,
        ),
      },
    ];
    if (secondary)
      reports.push({
        series: secondary,
        data: await workFertilityReport(
          db,
          organization,
          filters,
          secondary,
          options,
        ),
      });
    return reports;
  });
  if (!data) return new Response(null, { status: 404 });

  const rows = data.flatMap(({ series, data }) => [
    { label: "Все выбранные пробы", ...data.summary, series },
    ...data.comparisons.map((row) => ({
      ...row,
      series,
      label:
        filters.group === "season"
          ? fertilitySeasonLabel(row.label, "ru")
          : row.label,
    })),
  ]);
  const csv = serializeReportCsv([
    [
      "Группа",
      "Материал",
      "Показатель",
      "Единица",
      "Методика",
      "Документ методики",
      "Отбор с",
      "Отбор по",
      "Утверждённых проб",
      "Проб с числовым результатом",
      "Без числового результата, %",
      "Числовых измерений",
      "Измерения с < или >",
      "Минимум",
      "Максимум",
      "Среднее",
      "Медиана",
    ],
    ...rows.map((row) => {
      const missing = missingSampleFraction(row);
      return [
        row.label,
        materialLabel[row.series.material],
        row.series.analyte,
        row.series.unit,
        row.series.method,
        row.series.reference,
        filters.from,
        filters.to,
        row.samples,
        row.sampled,
        missing === null ? null : missing * 100,
        row.measured,
        row.qualified,
        row.minimum,
        row.maximum,
        row.average,
        row.median,
      ];
    }),
  ]);
  return new Response("\uFEFF" + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="agroscan-fertility.csv"',
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
