"use client";

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  MapPinned,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  FlaskConical,
  Layers3,
  MapPin,
  Plus,
  ReceiptText,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  can,
  canCreateFieldReports,
  isApprovedSampleStatus,
  organizations,
  type Sample,
  type SampleType,
} from "@/domain";
import { statusText } from "@/features/records/labels";
import { choose, messages, type Language } from "@/locales/messages";
import { regions } from "@/features/regions/catalog";
import { useWorkspace } from "@/providers/workspace";
import activityStyles from "./activity.module.css";
import { OverviewMap } from "./overview-map";
import { repository } from "@/repositories";
import { competitionDemo } from "@/repositories/competition-demo";

const types: SampleType[] = ["soil", "water", "plant-tissue"];
const locale = { ru: "ru-KG", ky: "ky-KG", en: "en-GB" };
const day = 86_400_000;

function typeName(type: SampleType, language: Language) {
  if (type === "soil") return choose(language, "Почва", "Топурак", "Soil");
  if (type === "water") return choose(language, "Вода", "Суу", "Water");
  return choose(language, "Растения", "Өсүмдүктөр", "Plants");
}

function SampleChart({
  samples,
  language,
}: {
  samples: readonly Sample[];
  language: Language;
}) {
  const [period, setPeriod] = useState<"days" | "weeks">("days");
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const dates = new Intl.DateTimeFormat(locale[language], {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const step = period === "days" ? 3 : 7;
  const latest = samples.reduce(
    (end, sample) => Math.max(end, Date.parse(sample.sampledAt) || 0),
    0,
  );
  const endDay = Math.floor(latest / day) + 1;
  const bins = Array.from({ length: 7 }, (_, index) => {
    const start = endDay - (7 - index) * step;
    const counts: Record<SampleType, number> = {
      soil: 0,
      water: 0,
      "plant-tissue": 0,
    };
    for (const sample of samples) {
      const date = Math.floor(Date.parse(sample.sampledAt) / day);
      if (date >= start && date < start + step) counts[sample.type]++;
    }
    return {
      start,
      counts,
      total: types.reduce((sum, type) => sum + counts[type], 0),
    };
  });
  const max = Math.max(
    4,
    Math.ceil(Math.max(...bins.map(({ total }) => total)) / 4) * 4,
  );
  const chartTitle = local(
    "Динамика отбора",
    "Үлгү алуу динамикасы",
    "Sampling activity",
  );

  return (
    <section className="panel chart-panel" aria-labelledby="sample-chart-title">
      <div className="panel-title">
        <div>
          <h2 id="sample-chart-title">{chartTitle}</h2>
          <p>
            {local(
              "Количество проб по датам и типам",
              "Күндөр жана түрлөр боюнча үлгүлөр",
              "Sample counts by date and type",
            )}
          </p>
        </div>
        <label className="chart-period">
          <CalendarDays size={15} aria-hidden />
          <select
            aria-label={local(
              "Период графика",
              "График мезгили",
              "Chart period",
            )}
            value={period}
            onChange={(event) =>
              setPeriod(event.target.value === "weeks" ? "weeks" : "days")
            }
          >
            <option value="days">
              {local("21 день", "21 күн", "21 days")}
            </option>
            <option value="weeks">
              {local("7 недель", "7 апта", "7 weeks")}
            </option>
          </select>
        </label>
      </div>
      {samples.length === 0 ? (
        <p className="dashboard-empty">
          {local(
            "Зафиксированных проб пока нет",
            "Катталган үлгүлөр азырынча жок",
            "No samples recorded yet",
          )}
        </p>
      ) : (
        <>
          <div
            className="chart"
            role="img"
            aria-label={
              chartTitle +
              ". " +
              bins
                .map(
                  (entry) =>
                    dates.format(entry.start * day) +
                    " " +
                    types
                      .map(
                        (type) =>
                          typeName(type, language) + " " + entry.counts[type],
                      )
                      .join(", "),
                )
                .join(". ")
            }
          >
            <div className="chart-ticks" aria-hidden>
              {[max, max * 0.75, max * 0.5, max * 0.25, 0].map((tick) => (
                <span key={tick}>{tick}</span>
              ))}
            </div>
            <div className="chart-columns" aria-hidden>
              {bins.map((entry) => (
                <div className="chart-column" key={entry.start}>
                  <div
                    className="chart-bar"
                    title={types
                      .map(
                        (type) =>
                          typeName(type, language) + " " + entry.counts[type],
                      )
                      .join(" · ")}
                  >
                    {types.map((type) => (
                      <span
                        key={type}
                        data-type={type}
                        style={{
                          height: (entry.counts[type] / max) * 100 + "%",
                        }}
                      />
                    ))}
                  </div>
                  <span className="chart-label">
                    {dates.format(entry.start * day)}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="chart-legend">
            {types.map((type) => (
              <span key={type}>
                <i data-type={type} />
                {typeName(type, language)}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export default function Dashboard() {
  const { data, scope, language, loading, error, refresh } = useWorkspace();
  const [preparing, setPreparing] = useState(false);
  const [demoError, setDemoError] = useState("");
  const demoReady = data.samples.some(
    ({ id, status }) =>
      id === competitionDemo.sampleId && isApprovedSampleStatus(status),
  );
  const canPrepareDemo =
    can(scope.role, "samples", "create") && canCreateFieldReports(scope.role);
  const t = messages[language];
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const number = new Intl.NumberFormat(locale[language], {
    maximumFractionDigits: 1,
  });
  const readable = (kind: Parameters<typeof can>[1]) =>
    can(scope.role, kind, "read");
  const org = organizations.find(({ id }) => id === scope.organizationId);
  const activity = [...data.samples]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5);
  const activeFields = data.fields.filter(
    ({ status }) => status !== "archived",
  );
  const surveyedArea = activeFields.reduce(
    (sum, field) => sum + (field.status === "surveyed" ? field.areaHa : 0),
    0,
  );
  const processing = data.samples.filter(({ status }) =>
    ["received", "in-preparation", "in-analysis", "quality-review"].includes(
      status,
    ),
  ).length;
  const approved = data.samples.filter(({ status }) =>
    isApprovedSampleStatus(status),
  ).length;
  const totalOrders = data.orders.filter(
    (order) => !["delivered", "cancelled"].includes(order.status),
  ).length;
  const cards = [
    {
      kind: "farms",
      icon: MapPinned,
      label: t.regionSelection,
      subtitle: local(
        "Областей Кыргызстана",
        "Кыргызстандын облустары",
        "Regions of Kyrgyzstan",
      ),
      value: regions.length,
      unit: "",
      href: "/regions",
      tone: "green",
    },
    {
      kind: "fields",
      icon: Layers3,
      label: t.fields,
      subtitle: local(
        `Обследовано ${number.format(surveyedArea)} га`,
        `Изилденген аянт ${number.format(surveyedArea)} га`,
        `${number.format(surveyedArea)} ha surveyed`,
      ),
      value: activeFields.filter(
        (field) => field.status === "surveyed" && !field.archivedAt,
      ).length,
      unit: "",
      href: "/fields",
      tone: "yellow",
    },
    {
      kind: "samples",
      icon: FlaskConical,
      label: t.samples,
      subtitle: local(
        `В обработке ${number.format(processing)} · утверждено ${number.format(approved)}`,
        `Иштетилүүдө ${number.format(processing)} · бекитилди ${number.format(approved)}`,
        `${number.format(processing)} processing · ${number.format(approved)} approved`,
      ),
      value: data.samples.filter(({ status }) => status !== "draft").length,
      unit: "",
      href: "/laboratory/samples",
      tone: "blue",
    },
    {
      kind: "orders",
      icon: ReceiptText,
      label: t.orders,
      subtitle: local(
        "Заказы в работе",
        "Иштелип жаткан буйрутмалар",
        "Orders in progress",
      ),
      value: totalOrders,
      unit: "",
      href: "/orders",
      tone: "violet",
    },
  ] as const;

  return (
    <div className="dashboard">
      <div className="dashboard-heading">
        <div>
          <h1>{t.dashboard}</h1>
          <p>
            {local(
              "Показатели полей, образцов и заказов вашей организации",
              "Уюмуңуздун талаа, үлгү жана буйрутма көрсөткүчтөрү",
              "Field, sample, and order metrics for your organization",
            )}
          </p>
        </div>
        <span className="dashboard-region">
          <MapPin size={15} aria-hidden />
          {org?.region ?? t.workspace}
        </span>
      </div>
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-org">
            <MapPin size={15} aria-hidden />
            {org?.name ?? "AgroScanKG"}
          </div>
          <h2>
            {local(
              "Полевые работы и лаборатория",
              "Талаа иштери жана лаборатория",
              "Fieldwork and laboratory",
            )}
          </h2>
          <p>
            {local(
              "Поля, пробоотбор и ход заказов в одном рабочем пространстве.",
              "Талаалар, үлгү алуу жана буйрутмалар бир иш мейкиндигинде.",
              "Fields, sampling, and order progress in one workspace.",
            )}
          </p>
          {can(scope.role, "samples", "create") ? (
            <Link className="hero-link" href="/sampling/new">
              <Plus size={16} aria-hidden />
              {local(
                "Зарегистрировать пробу",
                "Үлгү каттоо",
                "Register sample",
              )}
              <ArrowUpRight size={16} aria-hidden />
            </Link>
          ) : (
            <a className="hero-link" href="#workspace-metrics">
              <ArrowDownRight size={16} aria-hidden />
              {local(
                "Смотреть показатели",
                "Көрсөткүчтөрдү көрүү",
                "View metrics",
              )}
            </a>
          )}
        </div>
        {!loading && !error && readable("fields") && (
          <OverviewMap
            key={scope.organizationId + scope.role}
            language={language}
            fields={data.fields}
            samples={data.samples}
          />
        )}
      </section>
      {!loading &&
        !error &&
        scope.organizationId === competitionDemo.organizationId &&
        (demoReady || canPrepareDemo) && (
          <section
            className="panel activity-panel"
            aria-label="Демонстрация для жюри"
          >
            <div className="panel-title">
              <div>
                <h2>DEMO · Чуйская долина</h2>
                <p>
                  Проверенный контур поля и синтетические показатели NPK и pH.
                </p>
              </div>
            </div>
            {demoReady ? (
              <Link
                className="button button-primary"
                href={`/fields/${competitionDemo.fieldId}`}
              >
                Открыть поле FLD-1-001
              </Link>
            ) : (
              <button
                className="button button-primary"
                disabled={preparing}
                onClick={async () => {
                  setPreparing(true);
                  setDemoError("");
                  try {
                    await repository.prepareCompetitionDemo(scope);
                    await refresh();
                  } catch (failure) {
                    setDemoError(
                      failure instanceof Error
                        ? failure.message
                        : "Набор DEMO не удалось подготовить.",
                    );
                  } finally {
                    setPreparing(false);
                  }
                }}
              >
                Подготовить DEMO для жюри
              </button>
            )}
            {demoError && <p role="alert">{demoError}</p>}
          </section>
        )}
      {error ? (
        <div className="panel dashboard-empty" role="alert">
          <p>
            {local(
              "Не удалось загрузить данные.",
              "Маалымат жүктөлгөн жок.",
              "Could not load data.",
            )}{" "}
            {error}
          </p>
          <button
            className="button button-secondary"
            onClick={() => void refresh()}
          >
            {t.retry}
          </button>
        </div>
      ) : (
        <>
          <section
            className="kpis"
            id="workspace-metrics"
            aria-label={local(
              "Ключевые показатели",
              "Негизги көрсөткүчтөр",
              "Key metrics",
            )}
            aria-busy={loading}
          >
            {cards
              .filter(({ kind }) => readable(kind))
              .map(
                ({ icon: Icon, label, subtitle, value, unit, href, tone }) => (
                  <Link key={href} className="panel metric" href={href}>
                    <div className="metric-top">
                      <span className="metric-icon" data-tone={tone}>
                        <Icon size={19} aria-hidden />
                      </span>
                      <ArrowUpRight size={17} aria-hidden />
                    </div>
                    <div className="metric-value">
                      {loading ? "…" : number.format(value)}
                      {unit && <span>{unit}</span>}
                    </div>
                    <strong>{label}</strong>
                    <small>{subtitle}</small>
                  </Link>
                ),
              )}
          </section>
          <div className="dashboard-secondary">
            {readable("samples") && (
              <SampleChart samples={data.samples} language={language} />
            )}
            {readable("samples") && (
              <section
                className="panel activity-panel"
                aria-labelledby="activity-title"
              >
                <div className="panel-title">
                  <div>
                    <h2 id="activity-title">
                      {local(
                        "Последние образцы",
                        "Акыркы үлгүлөр",
                        "Recent samples",
                      )}
                    </h2>
                    <p>
                      {local(
                        "Обновления в реестре",
                        "Реестрдеги жаңыртуулар",
                        "Registry updates",
                      )}
                    </p>
                  </div>
                  <ChartNoAxesColumnIncreasing size={19} aria-hidden />
                </div>
                {activity.length ? (
                  <table className={activityStyles.table} aria-labelledby="activity-title">
                    <thead><tr>
                      <th scope="col">{local("Проба","Үлгү","Sample")}</th>
                      <th scope="col">{local("Отбор","Алынган күнү","Collected")}</th>
                      <th scope="col">{local("Статус","Абалы","Status")}</th>
                    </tr></thead>
                    <tbody>{activity.map(sample => (
                      <tr key={sample.id}>
                        <th scope="row">
                          <Link href={"/laboratory/samples/" + sample.id}>
                            {sample.code}
                            <small>{typeName(sample.type, language)} · {data.fields.find(field=>field.id===sample.fieldId)?.name ?? sample.fieldId}</small>
                          </Link>
                        </th>
                        <td><time dateTime={sample.sampledAt}>{new Date(sample.sampledAt).toLocaleDateString(locale[language],{day:"numeric",month:"short",timeZone:"Asia/Bishkek"})}</time></td>
                        <td><span data-state={isApprovedSampleStatus(sample.status)?"approved":sample.status}>{statusText(sample.status,language)}</span></td>
                      </tr>
                    ))}</tbody>
                  </table>
                ) : (
                  <p className="dashboard-empty">
                    {loading
                      ? t.loading
                      : local(
                          "В реестре пока нет образцов",
                          "Реестрде үлгүлөр жок",
                          "There are no samples yet",
                        )}
                  </p>
                )}
                <Link className="activity-footer" href="/laboratory/samples">
                  {local("Все образцы", "Бардык үлгүлөр", "All samples")}
                  <ArrowRight size={16} aria-hidden />
                </Link>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}
