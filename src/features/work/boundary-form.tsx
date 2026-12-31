"use client";

import { useActionState, useState } from "react";
import { updateWorkBoundary } from "@/app/work/boundary-actions";
import { maxBoundaryBytes } from "@/features/gis/boundary";
import { BoundarySketch } from "./boundary-sketch";
import styles from "./work.module.css";

export function WorkBoundaryForm({
  organization,
  field,
  version,
  initial,
  draw = false,
}: {
  organization: string;
  field: string;
  version: number;
  initial: string;
  draw?: boolean;
}) {
  const [geometry, setGeometry] = useState(initial);
  const [drawing, setDrawing] = useState(draw);
  const [fileError, setFileError] = useState("");
  const [state, action, pending] = useActionState(updateWorkBoundary, {
    ok: false,
    message: "",
  });
  return (
    <form className={styles.form} aria-label="Сохранить контур" action={action}>
      <input type="hidden" name="organization" value={organization} />
      <input type="hidden" name="field" value={field} />
      <input type="hidden" name="version" value={version} />
      {!drawing && (
        <button
          type="button"
          className="button button-secondary"
          onClick={() => setDrawing(true)}
        >
          Рисовать на карте
        </button>
      )}
      {drawing && (
        <BoundarySketch
          field={field}
          initial={initial}
          cancel={() => setDrawing(false)}
          apply={(value) => {
            setGeometry(value);
            setFileError("");
            setDrawing(false);
          }}
        />
      )}
      <label>
        Загрузить GeoJSON
        <input
          type="file"
          accept=".geojson,.json,application/geo+json,application/json"
          disabled={pending}
          onChange={async ({ currentTarget }) => {
            const file = currentTarget.files?.[0];
            currentTarget.value = "";
            if (!file) return;
            setFileError("");
            if (file.size > maxBoundaryBytes) {
              setFileError("Размер GeoJSON превышает 250 КБ.");
              return;
            }
            try {
              setGeometry(await file.text());
            } catch {
              setFileError("Не удалось прочитать файл.");
            }
          }}
        />
      </label>
      <label>
        Координаты GeoJSON
        <textarea
          name="geometry"
          rows={9}
          spellCheck={false}
          required
          value={geometry}
          maxLength={maxBoundaryBytes}
          onChange={(event) => {
            setGeometry(event.target.value);
            setFileError("");
          }}
        />
      </label>
      {fileError && <p role="alert">{fileError}</p>}
      {state.message && !fileError && (
        <p role={state.ok ? "status" : "alert"}>{state.message}</p>
      )}
      <button disabled={pending} className="button button-primary">
        Сохранить контур
      </button>
    </form>
  );
}
