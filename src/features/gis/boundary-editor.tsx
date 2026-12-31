"use client";

import { useState } from "react";
import Link from "next/link";
import { MapPinned, Upload } from "lucide-react";
import { can, type Field, type Scope } from "@/domain";
import { choose, type Language } from "@/locales/messages";
import { repository } from "@/repositories";
import { useWorkspace } from "@/providers/workspace";
import { maxBoundaryBytes, parseFieldGeoJson } from "./boundary";
import { fieldAreaHa } from "./geometry";
import styles from "./boundary-editor.module.css";

export function BoundaryEditor({
  field,
  scope,
  language,
}: {
  field: Field;
  scope: Scope;
  language: Language;
}) {
  const { refresh } = useWorkspace();
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const [draft, setDraft] = useState<{
    text: string;
    original: Field["boundary"];
  } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const title = local("Граница поля", "Талаанын чеги", "Field boundary");
  const editable =
    can(scope.role, "fields", "update") &&
    !field.archivedAt &&
    field.status !== "archived";
  const hectares = fieldAreaHa(field);
  const invalid = local(
    "Укажите замкнутый Polygon или MultiPolygon с ненулевой площадью. Допустим один объект GeoJSON до 250 КБ.",
    "250 КБ чейинки бир жабык Polygon же MultiPolygon GeoJSON объектисин киргизиңиз.",
    "Enter one closed GeoJSON Polygon or MultiPolygon with nonzero area, up to 250 KB.",
  );

  async function save() {
    if (!draft || busy || !editable) return;
    setError("");
    let boundary: Field["boundary"];
    try {
      boundary = parseFieldGeoJson(draft.text);
    } catch {
      setError(invalid);
      return;
    }
    setBusy(true);
    try {
      await repository.updateFieldBoundary(
        scope,
        field.id,
        boundary,
        draft.original,
      );
      setDraft(null);
      setNotice(local("Граница сохранена", "Чек сакталды", "Boundary saved"));
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : invalid);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={"panel " + styles.panel} aria-label={title}>
      <header>
        <div>
          <h2>{title}</h2>
          <p>
            {hectares === undefined
              ? local(
                  "Контур не задан",
                  "Контур берилген эмес",
                  "No boundary recorded",
                )
              : local(
                  "Площадь по контуру",
                  "Контур боюнча аянт",
                  "Boundary area",
                ) +
                " " +
                new Intl.NumberFormat(language === "en" ? "en" : "ru", {
                  maximumFractionDigits: 2,
                }).format(hectares) +
                " " +
                local("га", "га", "ha")}
          </p>
        </div>
        <Link className="button button-secondary" href="/gis">
          <MapPinned size={16} aria-hidden />
          {local("GIS-карта", "GIS карта", "GIS map")}
        </Link>
      </header>
      {editable && !draft && (
        <button
          type="button"
          className="button button-secondary"
          onClick={() => {
            setNotice("");
            setError("");
            setDraft({
              text: field.boundary
                ? JSON.stringify(field.boundary, null, 2)
                : "",
              original: field.boundary,
            });
          }}
        >
          {local("Редактировать границу", "Чекти түзөтүү", "Edit boundary")}
        </button>
      )}
      {draft && (
        <div className={styles.editor}>
          <label className={styles.upload}>
            <Upload size={16} aria-hidden />
            <span>
              {local("Загрузить GeoJSON", "GeoJSON жүктөө", "Upload GeoJSON")}
            </span>
            <input
              type="file"
              accept=".geojson,.json,application/geo+json,application/json"
              disabled={busy}
              onChange={async (event) => {
                const file = event.currentTarget.files?.[0];
                if (!file) return;
                if (file.size > maxBoundaryBytes) {
                  setError(invalid);
                  return;
                }
                try {
                  const text = await file.text();
                  setDraft((current) =>
                    current ? { ...current, text } : current,
                  );
                  setError("");
                } catch {
                  setError(invalid);
                }
              }}
            />
          </label>
          <label className={styles.text}>
            {local(
              "Координаты GeoJSON",
              "GeoJSON координаттары",
              "GeoJSON coordinates",
            )}
            <textarea
              value={draft.text}
              maxLength={maxBoundaryBytes}
              disabled={busy}
              spellCheck={false}
              onChange={(event) => {
                setError("");
                setDraft({ ...draft, text: event.currentTarget.value });
              }}
            />
          </label>
          <div className={styles.actions}>
            <button
              type="button"
              className="button button-primary"
              disabled={busy || !draft.text.trim()}
              onClick={() => void save()}
            >
              {local("Сохранить границу", "Чекти сактоо", "Save boundary")}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setError("");
              }}
            >
              {local("Отмена", "Жокко чыгаруу", "Cancel")}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
