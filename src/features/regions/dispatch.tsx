"use client";
import Link from "next/link";
import { useSettings } from "@/providers/settings";
import { regionById, languageIndex } from "./catalog";
import { regionText } from "./region-copy";
export function DispatchTable({
  rows,
  organization,
}: {
  rows: { region: string; count: number }[];
  organization: string;
}) {
  const lang = useSettings((s) => s.language),
    t = regionText(lang);
  return (
    <section className="panel region-panel">
      <h2>{t.queue}</h2>
      <table className="dispatch-table">
        <thead>
          <tr>
            <th>№</th>
            <th>{t.region}</th>
            <th>{t.count}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.region}>
              <td>{i + 1}</td>
              <td>
                <Link
                  href={`/work/${organization}/dispatch?region=${encodeURIComponent(r.region)}`}
                >
                  {regionById(r.region)?.[languageIndex[lang]] ?? r.region}
                </Link>
              </td>
              <td>{r.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <p>
          {
            {
              ru: "Заявок на выезд пока нет.",
              ky: "Азырынча арыз жок.",
              en: "No pending visits.",
            }[lang]
          }
        </p>
      )}
    </section>
  );
}
