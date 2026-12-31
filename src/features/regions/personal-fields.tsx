"use client";
import Link from "next/link";
import type { ScannedPlot } from "@/server/scanned-plots";
import { useSettings } from "@/providers/settings";
import { choose, messages } from "@/locales/messages";
export function PersonalFields({
  rows,
  authenticated,
}: {
  rows: ScannedPlot[];
  authenticated: boolean;
}) {
  const { language, setTerritory } = useSettings();
  const t = (r: string, k: string, e: string) => choose(language, r, k, e);
  return (
    <section className="panel region-panel">
      <h1>{messages[language].fields}</h1>
      {rows.map((f) => (
        <Link
          key={f.id}
          href="/regions#village-map"
          onClick={() =>
            setTerritory({
              region: f.region,
              district: f.district,
              village: f.village_id,
            })
          }
        >
          {f.name} · {f.village_name} ·{" "}
          {new Intl.NumberFormat(language, { maximumFractionDigits: 6 }).format(
            f.area,
          )}{" "}
          {language === "en" ? "ha" : "га"}
        </Link>
      ))}
      {!rows.length && (
        <p>
          {authenticated
            ? t(
                "Пока нет полей с лабораторными измерениями.",
                "Лабораториялык өлчөөлөрү бар талаалар азырынча жок.",
                "No fields with laboratory measurements yet.",
              )
            : t(
                "Войдите, чтобы увидеть свои обследованные поля.",
                "Текшерилген талааларыңызды көрүү үчүн кириңиз.",
                "Sign in to see your surveyed fields.",
              )}
        </p>
      )}
      <Link
        className="button button-primary"
        href={authenticated ? "/regions" : "/work/login?fields=1"}
      >
        {authenticated
          ? messages[language].regionSelection
          : t("Войти", "Кирүү", "Sign in")}
      </Link>
    </section>
  );
}
