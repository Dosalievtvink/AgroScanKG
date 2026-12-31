"use client";

import { ArrowUpRight, Search, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { canReadFieldReports, type EntityKind } from "@/domain";
import { messages } from "@/locales/messages";
import { useWorkspace } from "@/providers/workspace";
import { repository } from "@/repositories";
import { recordPaths } from "./navigation";

export function GlobalSearch() {
  const { data, scope, language } = useWorkspace();
  const t = messages[language];
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLocaleLowerCase();
  const reports = useQuery({
    queryKey: [
      "field-reports",
      scope.organizationId,
      scope.role,
      scope.customerId,
    ],
    queryFn: () => repository.listFieldReports(scope),
    enabled: !!normalized && canReadFieldReports(scope.role),
    staleTime: 0,
  });
  const entityResults = normalized
    ? (Object.keys(recordPaths) as EntityKind[]).flatMap((kind) =>
        data[kind].flatMap((record) => {
          const label = "name" in record ? record.name : record.code;
          const searchable = [
            "name",
            "code",
            "number",
            "email",
            "region",
            "crop",
            "id",
          ]
            .flatMap((key) => (key in record ? [Reflect.get(record, key)] : []))
            .join(" ")
            .toLocaleLowerCase();
          return searchable.includes(normalized)
            ? [{ label, kind, href: recordPaths[kind] + "/" + record.id }]
            : [];
        }),
      )
    : [];
  const reportResults =
    normalized && canReadFieldReports(scope.role)
      ? (reports.data ?? []).flatMap((report) =>
          [report.title, report.number, report.field.name, report.id].some(
            (value) => value.toLocaleLowerCase().includes(normalized),
          )
            ? [
                {
                  label: report.title,
                  kind: "reports" as const,
                  href: "/reports/" + report.id,
                },
              ]
            : [],
        )
      : [];
  const results = [...entityResults, ...reportResults].slice(0, 12);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        const panel = dialog.current;
        if (panel && !panel.open) panel.showModal();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <>
      <button
        className="search-trigger"
        onClick={() => dialog.current?.showModal()}
        aria-label={t.search}
      >
        <Search size={17} aria-hidden />
        <span>{t.search}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        className="search-dialog"
        aria-label={t.search}
        onClose={() => setQuery("")}
      >
        <div className="search-input">
          <Search size={19} aria-hidden />
          <input
            ref={input}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={t.search}
            placeholder={t.search}
          />
          <button
            className="icon-button"
            aria-label={
              language === "en"
                ? "Close"
                : language === "ky"
                  ? "Жабуу"
                  : "Закрыть"
            }
            onClick={() => dialog.current?.close()}
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="search-results">
          {results.length ? (
            results.map(({ label, kind, href }) => (
              <Link
                key={href}
                href={href}
                onClick={() => dialog.current?.close()}
              >
                <span>
                  {label}
                  <small>{t[kind]}</small>
                </span>
                <ArrowUpRight size={17} aria-hidden />
              </Link>
            ))
          ) : (
            <p>{normalized ? t.noResults : t.searchHint}</p>
          )}
        </div>
      </dialog>
    </>
  );
}
