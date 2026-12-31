"use client";
import { RegionFrame } from "@/features/regions/frame";
import { regionText } from "@/features/regions/region-copy";
import { useSettings } from "@/providers/settings";
import { choose } from "@/locales/messages";
export default function Training() {
  const language = useSettings((s) => s.language);
  const t = (r: string, k: string, e: string) => choose(language, r, k, e);
  return (
    <RegionFrame>
      <div className="region-layout">
        <header className="dashboard-heading">
          <h1>{regionText(language).training}</h1>
        </header>
        <p>
          {t(
            "Перед отбором согласуйте с лабораторией глубину, тару и условия хранения. Сушите пробу только по инструкции для заказанного анализа.",
            "Үлгүнүн тереңдигин, идишин жана сактоо шартын лабораториядан тактаңыз. Анализге ылайык көрсөтмө берилгенде гана кургатыңыз.",
            "Ask the laboratory about depth, containers and storage. Air-dry only when the requested test calls for it.",
          )}
        </p>
        <div className="region-lessons">
          {[
            [
              "RH_BcwdXIfY",
              t(
                "Как отобрать пробу почвы",
                "Топурак үлгүсүн алуу",
                "Taking a soil sample",
              ),
              "ЕвроХим · RU",
            ],
            [
              "GPkMNH0-dFc",
              t(
                "Как смешать, высушить и упаковать пробу",
                "Үлгүнү аралаштыруу, кургатуу жана таңгактоо",
                "Mixing, air-drying and packing the sample",
              ),
              "Penn State Extension · EN",
            ],
          ].map(([id, title, source]) => (
            <article className="panel region-panel" key={id}>
              <h2>{title}</h2>
              <iframe
                loading="lazy"
                title={title}
                allowFullScreen
                src={`https://www.youtube-nocookie.com/embed/${id}`}
              />
              <a
                href={`https://www.youtube.com/watch?v=${id}`}
                target="_blank"
                rel="noreferrer"
              >
                {source} · YouTube ↗
              </a>
            </article>
          ))}
        </div>
      </div>
    </RegionFrame>
  );
}
