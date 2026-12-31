"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Layers3 } from "lucide-react";
import type { Field, Sample } from "@/domain";
import { choose, messages, type Language } from "@/locales/messages";
import { createFarmFeatures, type MapItem } from "@/features/gis/geometry";
const FarmMap = dynamic(() => import("@/features/gis/map"), { ssr: false });

export function OverviewMap({
  fields,
  samples,
  language,
}: {
  fields: Field[];
  samples: Sample[];
  language: Language;
}) {
  const [samplesOn, setSamplesOn] = useState(true),
    [item, setItem] = useState<MapItem | null>(null);
  const all = useMemo(
    () => createFarmFeatures(fields, samples),
    [fields, samples],
  );
  const data = useMemo(
    () =>
      samplesOn
        ? all
        : {
            ...all,
            features: all.features.filter((f) => f.properties.kind === "field"),
          },
    [all, samplesOn],
  );
  const record = data.features.find(
    (f) => f.properties.id === item?.id && f.properties.kind === item.kind,
  )?.properties;
  const t = messages[language];
  if (!all.features.length) return null;
  return (
    <div className="ag-overview-map">
      <FarmMap
        data={data}
        dark
        base="satellite"
        selection={record ? item : null}
        select={setItem}
        zoomToSelection={0}
        labels={{
          map: t.gis,
          unavailable: choose(
            language,
            "Карта недоступна на устройстве.",
            "Карта бул түзмөктө жеткиликсиз.",
            "Map unavailable on this device.",
          ),
        }}
      />
      <div className="ag-map-tools">
        <button
          aria-pressed={samplesOn}
          onClick={() => setSamplesOn(!samplesOn)}
        >
          <Layers3 size={14} />
          {t.samples}
        </button>
        <Link
          href={
            record?.kind === "sample"
              ? "/laboratory/samples/" + record.id
              : record?.kind === "field"
                ? "/gis?field=" + record.id
                : "/gis"
          }
        >
          {record?.code ?? t.gis}
          <ArrowUpRight size={15} />
        </Link>
      </div>
    </div>
  );
}
