"use client";
import { Compass, Layers3 } from "lucide-react";
import { choose, type Language } from "@/locales/messages";
import { regions, languageIndex, type RegionId } from "./catalog";
import paths from "./atlas-paths.json";

// Label anchors in the same equirectangular frame as the NASA mosaic and boundaries.
const anchors: Record<RegionId, [number, number]> = {
  Chui: [74.55, 42.75],
  Naryn: [75.65, 41.38],
  Talas: [72.42, 42.53],
  "Issyk-Kul": [78.18, 42.3],
  Osh: [73.22, 40.18],
  "Jalal-Abad": [72.83, 41.57],
  Batken: [70.58, 39.98],
};
export function RegionAtlas({
  region,
  language,
  select,
  ready,
}: {
  region: string;
  language: Language;
  select: (id: RegionId) => void;
  ready: boolean;
}) {
  const title = choose(
    language,
    "Карта областей",
    "Облустар картасы",
    "Regional map",
  );
  return (
    <figure className="ag-atlas" aria-label={title}>
      <figcaption>
        <Layers3 size={16} /> {title}
      </figcaption>
      <span className="ag-north" aria-hidden="true">
        N<Compass size={22} />
      </span>
      <div className="ag-plate">
        <svg viewBox="0 0 1000 514" aria-hidden="true">
          <image
            href="/regions/kyrgyzstan.jpg"
            width="1000"
            height="514"
            preserveAspectRatio="none"
          />
          {regions.map(([id]) => (
            <path
              key={id}
              d={paths[id]}
              fillRule="evenodd"
              data-selected={region === id}
              onClick={() => {
                if (ready) select(id);
              }}
            />
          ))}
        </svg>
        {regions.map((r) => {
          const [lon, lat] = anchors[r[0]];
          return (
            <button
              key={r[0]}
              type="button"
              disabled={!ready}
              aria-pressed={region === r[0]}
              aria-label={title + " · " + r[languageIndex[language]]}
              onClick={() => select(r[0])}
              style={{
                left: ((lon - 68.4) / 12.6) * 100 + "%",
                top: ((43.65 - lat) / 4.85) * 100 + "%",
              }}
            >
              <i />
              {r[languageIndex[language]]}
            </button>
          );
        })}
      </div>
      <small>
        NASA Blue Marble ·{" "}
        <a href="https://www.geoboundaries.org/">geoBoundaries</a> ·{" "}
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
      </small>
    </figure>
  );
}
