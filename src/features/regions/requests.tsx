"use client";
import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useSettings } from "@/providers/settings";
import { choose } from "@/locales/messages";
import type { OwnRequest } from "@/server/own-requests";
import { cancelRequest } from "@/app/my-requests/cancel";
export function RequestView({
  rows,
  detail = false,
}: {
  rows: OwnRequest[];
  detail?: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine)
        start(() => router.refresh());
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [router]);
  const language = useSettings((s) => s.language);
  const t = (a: string, b: string, c: string) => choose(language, a, b, c);
  const dates = new Intl.DateTimeFormat(language, { timeZone: "Asia/Bishkek" });
  const num = new Intl.NumberFormat(language, { maximumFractionDigits: 6 });
  const stages = {
    accepted: t("Заявка принята", "Арыз кабыл алынды", "Received"),
    assigned: t("Выезд назначен", "Баруу белгиленди", "Visit scheduled"),
    collected: t("Пробы взяты", "Үлгүлөр алынды", "Sampled"),
    testing: t("Анализируем", "Талдоо жүрүүдө", "In analysis"),
    ready: t("Результат готов", "Жыйынтык даяр", "Ready"),
    cancelled: t("Отменена", "Жокко чыгарылды", "Cancelled"),
  };
  const ratings = {
    low: t("Мало", "Аз", "Low"),
    normal: t("Норма", "Норма", "Normal"),
    high: t("Много", "Көп", "High"),
  };
  const title = t("Мои заявки", "Менин арыздарым", "My requests");
  return (
    <section className="panel region-panel">
      {detail ? (
        <Link className="no-print" href="/my-requests">
          ← {title}
        </Link>
      ) : (
        <h1>{title}</h1>
      )}
      <div className="home-actions no-print">
        <button
          className="button button-secondary"
          disabled={pending}
          onClick={() => start(() => router.refresh())}
        >
          {pending
            ? "…"
            : t("Обновить статусы", "Абалды жаңыртуу", "Refresh status")}
        </button>
        <small>
          {t(
            "Следите за заявкой здесь. Дату выезда согласуем по телефону.",
            "Арызыңызды бул жерден текшериңиз. Баруу күнүн телефон аркылуу макулдашабыз.",
            "Track your request here. We will arrange the visit by phone.",
          )}
        </small>
      </div>
      {!rows.length && (
        <p>{t("Пока нет заявок", "Арыздар жок", "No requests yet")}</p>
      )}
      {rows.map(({ result: p, ...r }) => (
        <article className="panel region-panel advice" key={r.id}>
          <h2>
            <Link href={"/my-requests/" + r.id}>{r.name}</Link>
          </h2>
          <strong aria-live="polite">
            {stages[r.stage]}{" "}
            {r.stage === "assigned" && r.day && dates.format(new Date(r.day))}{" "}
            {r.cancellation}
          </strong>
          <p>
            {r.village} · {r.crop} · {num.format(r.area)}{" "}
            {language === "en" ? "ha" : "га"}
          </p>
          <details>
            <summary>{t("Подробнее", "Кененирээк", "Details")}</summary>№{" "}
            {r.id.slice(0, 8)} · {dates.format(r.created)}
          </details>
          {detail && !r.status && !r.cancellation && (
            <details>
              <summary>
                {t("Отменить заявку", "Арызды жокко чыгаруу", "Cancel request")}
              </summary>
              <form
                className="advice"
                action={cancelRequest.bind(null, r.id, null)}
              >
                <label>
                  {t("Причина", "Себеби", "Reason")}
                  <input name="reason" required maxLength={500} />
                </label>
                <button className="button button-secondary">
                  {t("Подтвердить отмену", "Ырастоо", "Confirm cancellation")}
                </button>
              </form>
            </details>
          )}
          {p && (
            <>
              <p>
                {t("Дата отбора", "Үлгү алынган күн", "Sample date")} ·{" "}
                {r.collected && dates.format(r.collected)} · {p.source}
              </p>
              {p.measurements.map((m, i) => (
                <p key={i}>
                  {m.analyte} ·{" "}
                  {m.qualifier === "equals"
                    ? ""
                    : m.qualifier === "less-than"
                      ? "<"
                      : ">"}
                  {m.value} {m.unit} ·{" "}
                  <b className="soil-rating" data-rating={p.ratings[i]}>
                    {ratings[p.ratings[i]]}
                  </b>{" "}
                  · {m.method}
                </p>
              ))}
              <h2>{p.summary}</h2>
              <p>
                {p.fertilizer} · {num.format(p.rate)}{" "}
                {t("кг/га", "кг/га", "kg/ha")} ·{" "}
                {t("на всё поле", "бардыгы", "total")} {num.format(p.total)}{" "}
                {language === "en" ? "kg" : "кг"}
              </p>
              <p>
                {p.timing} · {p.method}
              </p>
              <div className="home-actions no-print">
                <button
                  className="button button-primary"
                  onClick={() => window.print()}
                >
                  {t("Сохранить в PDF", "PDF сактоо", "Save PDF")}
                </button>
                <button
                  className="button button-secondary"
                  onClick={async () => {
                    setFeedback("");
                    try {
                      if (navigator.share)
                        await navigator.share({ url: location.href });
                      else {
                        await navigator.clipboard.writeText(location.href);
                        setFeedback(
                          t(
                            "Ссылка скопирована",
                            "Шилтеме көчүрүлдү",
                            "Link copied",
                          ),
                        );
                      }
                    } catch (error) {
                      if (!(
                        error instanceof DOMException &&
                        error.name === "AbortError"
                      ))
                        setFeedback(
                          t(
                            "Скопируйте адрес из браузера",
                            "Браузерден даректи көчүрүңүз",
                            "Copy the address from your browser",
                          ),
                        );
                    }
                  }}
                >
                  {t("Отправить ссылку", "Шилтемени жөнөтүү", "Share link")}
                </button>
                <small role="status">
                  {feedback}{" "}
                  {t(
                    "Ссылка открывается только в вашем аккаунте. Для передачи агроному сохраните PDF.",
                    "Шилтеме сиздин аккаунтта гана ачылат. Агроном үчүн PDF сактаңыз.",
                    "This link requires your account. Save a PDF to share with an agronomist.",
                  )}
                </small>
                <a href="https://wa.me/996552657676">
                  {t(
                    "Связаться с агрономом",
                    "Агрономго жазуу",
                    "Ask agronomist",
                  )}
                </a>
              </div>
            </>
          )}
        </article>
      ))}
      <Link className="button button-primary no-print" href="/regions">
        {t("Заказать анализ", "Талдоо заказ кылуу", "Order analysis")}
      </Link>
    </section>
  );
}
