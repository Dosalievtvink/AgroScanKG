"use client";

import {
  ArrowUpRight,
  CircleCheck,
  CircleX,
  FlaskConical,
  Inbox,
  ListChecks,
  Microscope,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { can, sampleTypes, type SampleStatus, type SampleType } from "@/domain";
import { statusText } from "@/features/records/labels";
import { choose, messages } from "@/locales/messages";
import { useWorkspace } from "@/providers/workspace";
import styles from "./laboratory-overview.module.css";

type Queue = {
  key: string;
  statuses: readonly SampleStatus[];
  icon: typeof Inbox;
  labels: readonly [string, string, string];
};

const laboratoryQueues: readonly Queue[] = [
  {
    key: "incoming",
    statuses: ["registered", "collected", "in-transit"],
    icon: Inbox,
    labels: ["Ожидают приёмки", "Кабыл алууну күтүүдө", "Awaiting intake"],
  },
  {
    key: "analysis",
    statuses: ["received", "in-preparation", "in-analysis"],
    icon: Microscope,
    labels: ["В лаборатории", "Лабораторияда", "In the laboratory"],
  },
  {
    key: "quality",
    statuses: ["quality-review"],
    icon: ListChecks,
    labels: ["На проверке", "Текшерүүдө", "Under review"],
  },
] as const;

const qualityQueues: readonly Queue[] = [
  laboratoryQueues[2],
  {
    key: "approved",
    statuses: ["approved", "report-generated", "delivered"],
    icon: CircleCheck,
    labels: ["Утверждены", "Бекитилди", "Approved"],
  },
  {
    key: "rejected",
    statuses: ["rejected"],
    icon: CircleX,
    labels: ["Отклонены", "Четке кагылды", "Rejected"],
  },
];

export function LaboratoryOverview({ quality = false }: { quality?: boolean }) {
  const { data, scope, language, loading, error, refresh } = useWorkspace();
  const queues = quality ? qualityQueues : laboratoryQueues;
  const [queue, setQueue] = useState(quality ? "quality" : "analysis");
  const [material, setMaterial] = useState<SampleType | "all">("all");
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const t = messages[language];
  const selected = queues.find(({ key }) => key === queue) ?? queues[0];
  const allowed = can(scope.role, "samples", "read");
  const samples = data.samples.filter(
    (sample) =>
      !sample.archivedAt && (material === "all" || sample.type === material),
  );
  const visible = samples
    .filter(({ status }) => selected.statuses.includes(status))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const fields = new Map(data.fields.map(({ id, name }) => [id, name]));

  return (
    <div className={styles.layout}>
      <div className="dashboard-heading">
        <div>
          <h1>
            {quality
              ? t.qualityControl
              : local("Лаборатория", "Лаборатория", "Laboratory")}
          </h1>
          <p>
            {quality
              ? local(
                  "Откройте карточку образца, чтобы проверить измерения и зафиксировать решение.",
                  "Өлчөөлөрдү текшерип, чечимди каттоо үчүн үлгүнүн карточкасын ачыңыз.",
                  "Open a sample to review measurements and record a decision.",
                )
              : local(
                  "Приёмка проб, подготовка и ввод результатов",
                  "Үлгүлөрдү кабыл алуу, даярдоо жана жыйынтык киргизүү",
                  "Sample intake, preparation, and result entry",
                )}
          </p>
        </div>
        {allowed && (
          <Link className="button button-secondary" href="/laboratory/samples">
            {t.samples}
            <ArrowUpRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      {!allowed ? (
        <div className="panel dashboard-empty" role="status">
          {local(
            "У этой роли нет доступа к образцам",
            "Бул роль үлгүлөрдү көрө албайт",
            "This role cannot view samples",
          )}
        </div>
      ) : error ? (
        <div className="panel dashboard-empty" role="alert">
          <p>{error}</p>
          <button
            className="button button-secondary"
            onClick={() => void refresh()}
          >
            {t.retry}
          </button>
        </div>
      ) : (
        <>
          <label className={styles.filter}>
            {local("Материал", "Материал", "Material")}
            <select
              value={material}
              onChange={(event) =>
                setMaterial(event.target.value as SampleType | "all")
              }
            >
              <option value="all">
                {local("Все материалы", "Бардык материалдар", "All materials")}
              </option>
              {sampleTypes.map((type) => (
                <option key={type} value={type}>
                  {statusText(type, language)}
                </option>
              ))}
            </select>
          </label>
          <div
            className={styles.queues}
            role="group"
            aria-label={local(
              "Этап обработки",
              "Иштетүү этабы",
              "Processing stage",
            )}
          >
            {queues.map(({ key, statuses, icon: Icon, labels }) => (
              <button
                key={key}
                className={"panel " + styles.queue}
                type="button"
                aria-pressed={queue === key}
                onClick={() => setQueue(key)}
              >
                <span className="metric-icon">
                  <Icon size={19} aria-hidden />
                </span>
                <strong>
                  {loading
                    ? "…"
                    : samples.filter(({ status }) => statuses.includes(status))
                        .length}
                </strong>
                <span>{local(labels[0], labels[1], labels[2])}</span>
              </button>
            ))}
          </div>
          <section
            className={"panel " + styles.results}
            aria-busy={loading}
            aria-labelledby="laboratory-queue-title"
          >
            <h2 id="laboratory-queue-title">
              {local(
                selected.labels[0],
                selected.labels[1],
                selected.labels[2],
              )}
            </h2>
            {loading ? (
              <p className="dashboard-empty" role="status">
                {t.loading}
              </p>
            ) : visible.length ? (
              <ul>
                {visible.map((sample) => (
                  <li key={sample.id}>
                    <Link
                      className={styles.row}
                      href={"/laboratory/samples/" + sample.id}
                    >
                      <span className="metric-icon">
                        <FlaskConical size={17} aria-hidden />
                      </span>
                      <span className={styles.record}>
                        <strong>{sample.code}</strong>
                        <small>
                          {[
                            statusText(sample.type, language),
                            fields.get(sample.fieldId),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </span>
                      <span className="pill">
                        {statusText(sample.status, language)}
                      </span>
                      <ArrowUpRight size={16} aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dashboard-empty">
                {local(
                  "На этом этапе нет образцов для выбранного материала.",
                  "Бул этапта тандалган материал боюнча үлгүлөр жок.",
                  "No samples of the selected material at this stage.",
                )}
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
