import { adviceHistory } from "@/server/advice";
import { requireWorkSession } from "@/server/work-access";
import { revalidatePath } from "next/cache";
import { labDate } from "@/server/work-laboratory";
export async function Advice({
  org,
  report,
  labels,
}: {
  org: string;
  report: string;
  labels: string[];
}) {
  const rows = await adviceHistory(
    org,
    report,
    (await requireWorkSession()).user.id,
  );
  if (!rows) return null;
  const prior = rows[0]?.plan;
  async function save(data: FormData) {
    "use server";
    await adviceHistory(
      org,
      report,
      (await requireWorkSession()).user.id,
      data,
    );
    revalidatePath("/work/" + org + "/reports/" + report);
  }
  return (
    <section className="panel region-panel no-print">
      <h2>План для фермера</h2>
      <form action={save} className="advice">
        <input type="hidden" name="revision" value={rows[0]?.revision ?? ""} />
        {labels.map((label, i) => (
          <label key={i}>
            {label}
            <select
              required
              name="rating"
              defaultValue={prior?.ratings[i] ?? ""}
            >
              <option value="">Оценить</option>
              <option value="low">Мало</option>
              <option value="normal">Норма</option>
              <option value="high">Много</option>
            </select>
          </label>
        ))}
        {(
          [
            ["source", "Метод исследования (прибор или лаборатория)"],
            ["summary", "Вывод"],
            ["fertilizer", "Удобрение"],
            ["rate", "кг/га"],
            ["timing", "Срок"],
            ["method", "Способ внесения"],
          ] as const
        ).map(([key, title]) => (
          <label key={key}>
            {title}
            <input
              required
              name={key}
              type={key === "rate" ? "number" : "text"}
              min="0"
              step="any"
              maxLength={500}
              defaultValue={prior?.[key]}
            />
          </label>
        ))}
        <button className="button button-secondary" name="mode" value="draft">
          Сохранить черновик
        </button>
        <button className="button button-primary" name="mode" value="approve">
          Утвердить и открыть фермеру
        </button>
      </form>
      <details>
        <summary>История изменений</summary>
        {rows.map((r) => (
          <p key={r.revision}>
            {labDate(r.created_at)} · {r.approved ? "Утверждено" : "Черновик"} ·{" "}
            {r.plan.summary} · {r.plan.fertilizer} {r.plan.rate} кг/га ·{" "}
            {r.plan.timing} · {r.plan.method} · {r.plan.source} ·{" "}
            {r.plan.ratings.join(", ")}
          </p>
        ))}
      </details>
    </section>
  );
}
