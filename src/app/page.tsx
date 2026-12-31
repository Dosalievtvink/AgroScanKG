"use client";
import { useState } from "react";
import { ArrowUpRight, MapPin } from "lucide-react";
import { competitionReadings } from "@/repositories/competition-demo";
import { regions, languageIndex } from "@/features/regions/catalog";
import Link from "next/link";
import { RegionFrame } from "@/features/regions/frame";
import { useSettings } from "@/providers/settings";
import { choose } from "@/locales/messages";
export default function Index() {
  const { language, setTerritory } = useSettings();
  const [active, setActive] = useState(0);
  const readings = competitionReadings("2026-01-01T00:00:00Z");
  const labels = [
    ["Азот", "Азот", "Nitrogen"],
    ["Фосфор", "Фосфор", "Phosphorus"],
    ["Калий", "Калий", "Potassium"],
    ["Кислотность", "Кычкылдуулук", "Acidity"],
  ] as const;
  const t = (a: string, b: string, c: string) => choose(language, a, b, c);
  return (
    <RegionFrame>
      <div className="soil-home">
        <section className="soil-cover">
          <div className="flow-grid">
            <span className="soil-tag">
              {t(
                "Анализ почвы · Кыргызстан",
                "Топурак талдоо · Кыргызстан",
                "Soil testing · Kyrgyzstan",
              )}
            </span>
            <h1>
              {t(
                "Проверим почву на вашем поле и подскажем, что вносить",
                "Талааңыздын топурагын текшерип, кандай жер семирткич керек экенин айтабыз",
                "We test your soil and explain what to apply",
              )}
            </h1>
            <p>
              {t(
                "Измерим NPK и pH. Агроном рассчитает дозу на гектар и на всё поле, чтобы вы не покупали лишние удобрения.",
                "NPK жана pH өлчөйбүз. Ашыкча жер семирткич албаш үчүн агроном гектарга жана бүт талаага керектүү көлөмдү эсептейт.",
                "We test NPK and pH. An agronomist calculates how much to buy per hectare and for your whole field.",
              )}
            </p>
            <strong>≈ 999 {t("сом", "сом", "KGS")}</strong>
            <div className="home-actions">
              <Link className="button button-primary" href="/regions">
                {t("Заказать анализ", "Талдоо заказ кылуу", "Order analysis")}
              </Link>{" "}
              <a
                className="button button-secondary"
                href="https://wa.me/996552657676"
              >
                {t(
                  "Написать в WhatsApp",
                  "WhatsApp аркылуу жазуу",
                  "Message on WhatsApp",
                )}
              </a>
            </div>
            <Link href="/work/login">
              {t(
                "Вход для лаборатории и агрономов",
                "Лаборатория жана агрономдор үчүн кирүү",
                "Staff sign-in",
              )}{" "}
              ↗
            </Link>
          </div>
          <article className="panel flow-grid">
            <div className="preview-title">
              <h2>{t("Чуйская область", "Чүй облусу", "Chuy region")}</h2>
              <small>DEMO</small>
            </div>
            <div className="readings">
              {readings.map((r, i) => (
                <button
                  key={r.analyte}
                  aria-pressed={active === i}
                  onClick={() => setActive(i)}
                >
                  {["N", "P", "K", "pH"][i]}
                  <strong>
                    {new Intl.NumberFormat(language).format(r.value)}
                  </strong>
                  <small>{i === 3 ? "pH" : t("мг/кг", "мг/кг", "mg/kg")}</small>
                </button>
              ))}
            </div>
            <p aria-live="polite">
              <b>
                {t(labels[active][0], labels[active][1], labels[active][2])}
              </b>{" "}
              ·{" "}
              {active === 3
                ? t(
                    "Реакция почвы влияет на доступность питания.",
                    "Топурактын реакциясы азыктын жеткиликтүүлүгүнө таасир этет.",
                    "Soil pH affects nutrient availability.",
                  )
                : t(
                    "Для расчёта дозы нужны культура и метод анализа.",
                    "Ченди эсептөө үчүн өсүмдүк жана талдоо ыкмасы керек.",
                    "The crop and test method determine how to interpret the value.",
                  )}
            </p>
            <a href="/showcase/AgroScanKG-DEMO-Chuy.pdf">
              {t(
                "Открыть демо-отчёт Чуйской области",
                "Чүй облусунун демо отчётун ачуу",
                "Open Chuy demo report",
              )}{" "}
              ↗
            </a>
          </article>
        </section>
        <section className="flow-grid">
          <h2>
            {t(
              "Где находится поле?",
              "Талаа кайда жайгашкан?",
              "Where is your field?",
            )}
          </h2>
          <div className="flow-grid areas">
            {regions.map((r) => (
              <Link
                key={r[0]}
                href="/regions"
                onClick={() =>
                  setTerritory({ region: r[0], district: "", village: "" })
                }
              >
                {r[languageIndex[language]]}
                <MapPin size={16} />
              </Link>
            ))}
            {[
              t("г. Бишкек", "Бишкек ш.", "Bishkek city"),
              t("г. Ош", "Ош ш.", "Osh city"),
            ].map((city) => (
              <a
                key={city}
                href={
                  "https://wa.me/996552657676?text=" +
                  encodeURIComponent(
                    city +
                      " · " +
                      t(
                        "Уточнить выезд",
                        "Барууну тактоо",
                        "Check availability",
                      ),
                  )
                }
              >
                {city} · WhatsApp
                <ArrowUpRight size={16} />
              </a>
            ))}
          </div>
        </section>
        <ol>
          {[
            t("Заявка", "Арыз", "Request"),
            t("Выезд", "Талаага баруу", "Visit"),
            t("Анализ", "Талдоо", "Analysis"),
            t("Рекомендации", "Сунуштар", "Advice"),
          ].map((step, i) => (
            <li key={step}>
              <b>0{i + 1}</b> {step}
            </li>
          ))}
        </ol>
        <div className="home-details">
          <section className="panel region-panel">
            <h2>
              ≈ 999 {t("сом", "сом", "KGS")} ·{" "}
              {t("наличные или QR", "нак же QR", "cash or QR")}
            </h2>
            <p>
              {t(
                "Район выезда, дату и срок результата уточним по телефону.",
                "Аймакты, күндү жана жыйынтык мөөнөтүн телефон аркылуу тактайбыз.",
                "Call to confirm coverage, visit and result dates.",
              )}
            </p>
            <a href="/showcase/AgroScanKG-DEMO-Chuy.pdf">
              {t("Пример отчёта", "Отчёттун мисалы", "Sample report")} · DEMO
              PDF
            </a>
          </section>
          <section className="panel region-panel" id="help">
            <h2>AgroScanKG · {t("Помощь", "Жардам", "Help")}</h2>
            <p>
              {t(
                "Помогаем фермерам Кыргызстана от отбора проб до плана удобрений.",
                "Кыргызстандын дыйкандарына үлгү алуудан жер семирткичтердин планына чейин жардам беребиз.",
                "We help farmers in Kyrgyzstan from sampling to fertiliser planning.",
              )}
            </p>
            <a href="tel:+996552657676">0552 657 676</a>
            <a href="https://wa.me/996552657676">WhatsApp</a>
          </section>
        </div>
      </div>
    </RegionFrame>
  );
}
