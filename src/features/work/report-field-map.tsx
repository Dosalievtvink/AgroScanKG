import type { FieldBoundary, Position } from "@/domain/types";
import styles from "@/features/reports/reports.module.css";
import { choose, type Language } from "@/locales/messages";

const width = 620;
const height = 240;
const padding = 27;

export function ReportFieldMap({
  boundary,
  samples,
  boundaryOnly = false,
  language = "ru",
  attribution,
}: {
  boundary?: FieldBoundary | null;
  boundaryOnly?: boolean;
  language?: Language;
  attribution?: string;
  samples: {
    code: string;
    latitude?: number | null;
    longitude?: number | null;
  }[];
}) {
  const rings = !boundary
    ? []
    : boundary.type === "Polygon"
      ? boundary.coordinates
      : boundary.coordinates.flat();
  const points = samples.flatMap(({ code, latitude, longitude }) =>
    latitude == null || longitude == null
      ? []
      : [{ code, position: [longitude, latitude] as Position }],
  );
  const positions = [
    ...rings.flat(),
    ...points.map(({ position }) => position),
  ];
  const origin = positions[0];
  if (!origin) return null;

  const longitudeFactor = Math.max(0.01, Math.cos((origin[1] * Math.PI) / 180));
  const offset = ([longitude, latitude]: Position): Position => [
    (((longitude - origin[0] + 540) % 360) - 180) * longitudeFactor,
    origin[1] - latitude,
  ];
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (const position of positions) {
    const [x, y] = offset(position);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const scale = Math.min(
    (width - padding * 2) / Math.max(maxX - minX, 0.0001),
    (height - padding * 2) / Math.max(maxY - minY, 0.0001),
  );
  const project = (position: Position): Position => {
    const [x, y] = offset(position);
    return [
      width / 2 + (x - (minX + maxX) / 2) * scale,
      height / 2 + (y - (minY + maxY) / 2) * scale,
    ];
  };
  const outline = rings
    .map(
      (ring) =>
        `M${ring
          .map((position) =>
            project(position)
              .map((axis) => axis.toFixed(2))
              .join(","),
          )
          .join("L")}Z`,
    )
    .join(" ");
  const markers = new Map<string, { position: Position; indexes: number[] }>();
  points.forEach(({ position }, index) => {
    const key = position.join(",");
    const marker = markers.get(key);
    if (marker) marker.indexes.push(index + 1);
    else markers.set(key, { position, indexes: [index + 1] });
  });

  return (
    <figure className={styles.fieldReportMap}>
      <figcaption>
        <h2>
          {boundaryOnly
            ? choose(
                language,
                "Контур поля",
                "Талаанын контуру",
                "Field outline",
              )
            : choose(
                language,
                "Схема отбора проб",
                "Үлгү алуу схемасы",
                "Sampling map",
              )}
        </h2>
        <p>
          {boundaryOnly
            ? choose(language, "Север сверху.", "Түндүк өйдө.", "North is up.")
            : choose(
                language,
                "Север сверху. Точки показаны по координатам отбора.",
                "Түндүк өйдө. Чекиттер үлгү алуу координаттары боюнча көрсөтүлдү.",
                "North is up. Points show the recorded sampling coordinates.",
              )}
          {attribution && <> · {attribution}</>}
        </p>
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={
          boundaryOnly
            ? choose(
                language,
                "Граница поля",
                "Талаанын чеги",
                "Field boundary",
              )
            : choose(
                language,
                "Расположение границы и точек отбора на поле",
                "Талаанын чеги жана үлгү алуу чекиттери",
                "Field boundary and sampling points",
              )
        }
      >
        {outline && <path d={outline} fillRule="evenodd" />}
        {[...markers].map(([key, { position, indexes }]) => {
          const [x, y] = project(position);
          const label =
            indexes.length > 2
              ? `${indexes[0]} +${indexes.length - 1}`
              : indexes.join(", ");
          return (
            <g key={key}>
              <title>
                {indexes.map((index) => points[index - 1].code).join(", ")}
              </title>
              <circle cx={x} cy={y} r={5} />
              <text x={x} y={y - 9} textAnchor="middle">
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      {points.length > 0 && (
        <ol>
          {points.map(({ code }) => (
            <li key={code}>{code}</li>
          ))}
        </ol>
      )}
    </figure>
  );
}
