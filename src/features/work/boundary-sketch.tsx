"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { parseFieldGeoJson } from "@/features/gis/boundary";
import { fieldAreaHa, type FarmFeatures } from "@/features/gis/geometry";
import type { Coordinate } from "@/features/gis/map";
import {
  polygonFromVertices,
  readCoordinate,
} from "@/features/gis/work-geometry";
import styles from "./work.module.css";

const FarmMap = dynamic(() => import("@/features/gis/map"), { ssr: false });
const labels = {
  map: "Редактор контура",
  unavailable: "Карта недоступна. Укажите вершины вручную ниже.",
  location: "Моё местоположение",
  full: "На весь экран",
  exit: "Выйти из полноэкранного режима",
};
const ignoreSelection = () => undefined;
const areaFormat = new Intl.NumberFormat("ru-KG", { maximumFractionDigits: 3 });

export function BoundarySketch({
  field,
  initial,
  apply,
  cancel,
}: {
  field: string;
  initial: string;
  apply: (geometry: string) => void;
  cancel: () => void;
}) {
  const [vertices, setVertices] = useState<Coordinate[]>([]);
  const [coordinates, setCoordinates] = useState("");
  const [focus, setFocus] = useState<Coordinate | null>(null);
  const data = useMemo<FarmFeatures>(() => {
    try {
      const geometry = parseFieldGeoJson(initial);
      return {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry,
            properties: { id: field, kind: "field", code: "Граница поля" },
          },
        ],
      };
    } catch {
      return { type: "FeatureCollection", features: [] };
    }
  }, [initial, field]);
  const next = readCoordinate(coordinates);
  const polygon = polygonFromVertices(vertices);
  const area = polygon ? fieldAreaHa({ boundary: polygon }) : undefined;

  return (
    <section className={styles.boundarySketch} aria-label="Рисование контура">
      <p>
        Отметьте минимум три вершины по порядку. Контур замыкается
        автоматически.
      </p>
      <FarmMap
        data={data}
        dark={false}
        selection={null}
        select={ignoreSelection}
        zoomToSelection={0}
        focus={focus}
        labels={labels}
        showCoordinates
        sketch={{
          points: vertices,
          polygon: true,
          add: (point) => setVertices((current) => [...current, point]),
        }}
      />
      <div className={styles.sketchActions}>
        <label>
          Координаты вершины
          <input
            value={coordinates}
            onChange={(event) => setCoordinates(event.target.value)}
            placeholder="42.86, 74.60"
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (next) setFocus(next);
            }}
          />
        </label>
        <button
          type="button"
          className="button button-secondary"
          disabled={!next}
          onClick={() => setFocus(next)}
        >
          Найти место
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={!next}
          onClick={() => {
            if (!next) return;
            setVertices((current) => [...current, next]);
            setCoordinates("");
          }}
        >
          Добавить вершину
        </button>
      </div>
      <p role="status">
        Вершин {vertices.length}
        {area !== undefined &&
          ` · Предварительная площадь ${areaFormat.format(area)} га`}
      </p>
      <div className={styles.sketchActions}>
        <button
          type="button"
          className="button button-secondary"
          disabled={vertices.length === 0}
          onClick={() => setVertices((current) => current.slice(0, -1))}
        >
          Убрать последнюю
        </button>
        <button
          type="button"
          className="button button-secondary"
          onClick={cancel}
        >
          Закрыть рисование
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={!polygon || !area}
          onClick={() => {
            if (polygon) apply(JSON.stringify(polygon, null, 2));
          }}
        >
          Использовать контур
        </button>
      </div>
    </section>
  );
}
