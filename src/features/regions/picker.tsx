"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { choose } from "@/locales/messages";
import { RegionAtlas } from "./atlas";
import { navigateAtlas } from "./atlas-camera";
import type { Map as LibreMap, Marker } from "maplibre-gl";
import { ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { useSettings } from "@/providers/settings";

import { submitPlot } from "@/app/work/intake-actions";
import {
  regions,
  districtName,
  districts,
  findVillage,
  villages,
  languageIndex,
  type Village,
} from "./catalog";
import type { FarmFeatures } from "@/features/gis/geometry";
import type { ScannedPlot } from "@/server/scanned-plots";
import { regionText } from "./region-copy";
const MapView = dynamic(() => import("@/features/gis/map"));

export function RegionPicker({
  applicant,
  authenticated,
  surveyed,
}: {
  applicant?: string;
  authenticated: boolean;
  surveyed: ScannedPlot[];
}) {
  const {
    territory,
    setTerritory: saveTerritory,
    language,
    hydrated,
    theme,
  } = useSettings();
  const { region, district, village } = territory;
  const t = regionText(language),
    index = languageIndex[language];
  const [registration, setRegistration] = useState(0);
  const mapData = useMemo<FarmFeatures>(
    () => ({
      type: "FeatureCollection",
      features: surveyed
        .filter(
          (f): f is ScannedPlot & { lon: number; lat: number } =>
            !!village &&
            f.village_id === village &&
            f.lon !== null &&
            f.lat !== null,
        )
        .map((f) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [f.lon, f.lat] },
          properties: {
            kind: "field",
            id: f.id,
            code: f.code,
            name: f.name,
            areaHa: f.area,
          },
        })),
    }),
    [surveyed, village],
  );
  const [point, setPoint] = useState<[number, number][]>([]);
  const [gpsCenter, setGpsCenter] = useState<[number, number]>();
  const setTerritory = useCallback(
    (next: typeof territory) => {
      setPoint([]);
      setGpsCenter(undefined);
      saveTerritory(next);
    },
    [saveTerritory],
  );
  const navigate = useCallback(
    (map: LibreMap, Pin: typeof Marker) =>
      navigateAtlas(
        map,
        Pin,
        region,
        district,
        village,
        language,
        (id) => setTerritory({ region: id, district: "", village: "" }),
        gpsCenter,
      ),
    [region, district, village, language, setTerritory, gpsCenter],
  );
  const selected = findVillage(region, district, village);
  const slider = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const track = slider.current;
    const active = track?.querySelector<HTMLButtonElement>(
      'button[aria-pressed="true"]',
    );
    if (!track || !active) return;
    const offset =
      active.getBoundingClientRect().left - track.getBoundingClientRect().left;
    track.scrollBy({
      left: offset + (active.offsetWidth - track.clientWidth) / 2,
    });
  }, [region, language]);
  return (
    <div className="region-layout ag-console">
      <div className="ag-stage">
        <div className="ag-intake">
          <header className="ag-heading">
            <span>
              <MapPin size={16} />{" "}
              {choose(language, "Кыргызстан", "Кыргызстан", "Kyrgyzstan")}
            </span>
            <h1>{t.title}</h1>
            <p>
              {choose(
                language,
                "Выберите область, район и село, чтобы отметить участок и заказать анализ почвы.",
                "Жер тилкесин белгилеп, топуракты талдоого берүү үчүн облус, район жана айылды тандаңыз.",
                "Select your region, district and village to locate your plot and request a soil test.",
              )}
            </p>
          </header>
          <section className="panel region-panel ag-selector">
            <div className="region-slider">
              <button
                className="icon-button"
                aria-label="←"
                onClick={() =>
                  slider.current?.scrollBy({ left: -260, behavior: "smooth" })
                }
              >
                <ChevronLeft />
              </button>
              <div
                ref={slider}
                className="region-track"
                role="group"
                aria-label={t.title}
              >
                {regions.map((r) => (
                  <button
                    key={r[0]}
                    disabled={!hydrated}
                    type="button"
                    aria-pressed={region === r[0]}
                    onClick={() => {
                      if (region !== r[0])
                        setTerritory({
                          region: r[0],
                          district: "",
                          village: "",
                        });
                    }}
                  >
                    {r[index]}
                  </button>
                ))}
              </div>
              <button
                className="icon-button"
                aria-label="→"
                onClick={() =>
                  slider.current?.scrollBy({ left: 260, behavior: "smooth" })
                }
              >
                <ChevronRight />
              </button>
            </div>
            {region && (
              <div className="region-controls">
                <label>
                  {t.district}
                  <select
                    value={district}
                    onChange={(e) =>
                      setTerritory({
                        region,
                        district: e.target.value,
                        village: "",
                      })
                    }
                  >
                    <option value="">{t.select}</option>
                    {districts(region).map((d) => (
                      <option key={d} value={d}>
                        {districtName(d, language)}
                      </option>
                    ))}
                  </select>
                </label>
                {district && (
                  <label>
                    {t.village}
                    <select
                      value={village}
                      onChange={(e) => {
                        const village = e.target.value;
                        setTerritory({ ...territory, village });
                      }}
                    >
                      <option value="">{t.select}</option>
                      {villages(region, district).map((v) => (
                        <option key={v[0]} value={v[0]}>
                          {v[index]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
          </section>
        </div>
        <div id="village-map" className="kg-map">
          <MapView
            navigateMap={navigate}
            data={mapData}
            dark={theme === "dark"}
            selection={null}
            select={() => {}}
            zoomToSelection={0}
            labels={{ map: t.gis, unavailable: t.mapUnavailable }}
            sketch={
              authenticated && selected
                ? {
                    points: point,
                    polygon: false,
                    add: ([x, y]) => setPoint([[x, y]]),
                  }
                : undefined
            }
          />
          <div className="kg-preview">
            <RegionAtlas
              region={region}
              language={language}
              ready={hydrated}
              select={(id) =>
                setTerritory({ region: id, district: "", village: "" })
              }
            />
          </div>
          {region && (
            <button
              type="button"
              className="kg-reset"
              onClick={() =>
                setTerritory({ region: "", district: "", village: "" })
              }
            >
              ↖{" "}
              {choose(
                language,
                "Все области",
                "Бардык облустар",
                "All regions",
              )}
            </button>
          )}
        </div>
      </div>
      {selected && (
        <Plot
          applicant={applicant}
          key={applicant + ":" + selected[0] + ":" + registration}
          village={selected}
          point={point}
          setPoint={setPoint}
          setCenter={setGpsCenter}
          authenticated={authenticated}
          another={() => {
            setPoint([]);
            setGpsCenter(undefined);
            setRegistration((n) => n + 1);
          }}
        />
      )}

      <small className="region-credit">
        <a href="https://data.humdata.org/dataset/hotosm_kgz_populated_places">
          © OpenStreetMap · HOT · ODbL
        </a>
        · <a href="/regions/borders/credits.txt">geoBoundaries · OSM</a>
        {region && (
          <>
            {" "}
            ·{" "}
            <a href="https://earthobservatory.nasa.gov/features/BlueMarble">
              NASA Blue Marble
            </a>
          </>
        )}
      </small>
    </div>
  );
}
function Plot({
  applicant,
  village,
  point,
  setPoint,
  setCenter,
  authenticated,
  another,
}: {
  point: [number, number][];
  setPoint: (p: [number, number][]) => void;
  setCenter: (p: [number, number]) => void;
  village: Village;
  applicant?: string;
  authenticated: boolean;
  another: () => void;
}) {
  const { language, territory } = useSettings(),
    t = regionText(language);

  const [state, setState] = useState<
    "" | "ok" | "invalid" | "unavailable" | "login"
  >("");
  const [submitted, setSubmitted] = useState("");
  const id = useRef(""),
    lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(1);
  const [gps, setGps] = useState("");
  const tr = (a: string, b: string, c: string) => choose(language, a, b, c);
  const lon = point[0]?.[0].toFixed(6) ?? "",
    lat = point[0]?.[1].toFixed(6) ?? "";
  return (
    <section className="panel region-panel">
      <div hidden={step !== 1 || state === "ok"}>
        <h2>
          <MapPin size={19} /> {t.gis} · {village[languageIndex[language]]}
        </h2>
        {authenticated && (
          <>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                const fail = () =>
                  setGps(
                    tr(
                      "Отметьте точку или продолжите с выбранным селом",
                      "Чекитти белгилеңиз же айыл менен улантыңыз",
                      "Mark a point or continue with your village",
                    ),
                  );
                if (!navigator.geolocation) return fail();
                setGps("…");
                navigator.geolocation.getCurrentPosition(
                  ({ coords: c }) => {
                    setPoint([[c.longitude, c.latitude]]);
                    setCenter([c.longitude, c.latitude]);
                    setGps("");
                  },
                  fail,
                  { timeout: 10000, enableHighAccuracy: true },
                );
              }}
            >
              {tr("Я сейчас на поле", "Мен талаадам", "I am on the field")}
            </button>
            <p role="status">
              {gps ||
                tr(
                  "Отметьте точку на карте или продолжите с выбранным селом.",
                  "Картадан чекитти белгилеңиз же айыл менен улантыңыз.",
                  "Mark a point or continue with your village.",
                )}
            </p>
          </>
        )}
        {point.length > 0 && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setPoint([]);
            }}
          >
            {tr("Снять отметку", "Белгини алып салуу", "Clear point")}
          </button>
        )}
      </div>
      <h2>
        {state !== "ok" && step + " / 3 · "}
        {t.request}
      </h2>
      {!authenticated || state === "login" ? (
        <Link href="/work/login?intake=1" className="button button-primary">
          {t.signIn}
        </Link>
      ) : state === "ok" ? (
        <>
          <p role="status">
            {t.ok} № {submitted.slice(0, 8)} ·{" "}
            {tr(
              "Мы позвоним для согласования выезда. Статус доступен в разделе «Мои заявки».",
              "Баруу күнүн телефон аркылуу макулдашабыз. Абалды «Менин арыздарым» бөлүмүнөн көрүңүз.",
              "We will call to arrange the visit. Track progress in My requests.",
            )}
          </p>
          <Link href={"/my-requests/" + submitted}>
            {tr("Открыть заявку", "Арызды ачуу", "View request")}
          </Link>
          <button
            type="button"
            className="button button-secondary"
            onClick={another}
          >
            {
              {
                ru: "Добавить ещё участок",
                ky: "Дагы тилке кошуу",
                en: "Add another plot",
              }[language]
            }
          </button>
        </>
      ) : (
        <form
          method="post"
          className="region-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (step < 3) {
              setState("");
              setStep(step + 1);
              return;
            }
            if (lock.current) return;
            lock.current = true;
            setBusy(true);
            const data = new FormData(e.currentTarget);
            id.current ||= crypto.randomUUID();
            data.set("id", id.current);
            data.set("applicant",applicant??"");
            setSubmitted(id.current);
            Object.entries(territory).forEach(([k, v]) => data.set(k, v));
            try {
              setState(await submitPlot(data));
            } catch {
              setState("unavailable");
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <input type="hidden" name="lat" value={lat} />
          <input type="hidden" name="lon" value={lon} />
          <div hidden={step !== 2}>
            <div className="region-controls">
              <label>
                {t.name}
                <input name="name" maxLength={120} />
              </label>
              <label>
                {t.area}
                <input
                  type="number"
                  name="area"
                  step="any"
                  min="0.000001"
                  max="1000000"
                  required={step === 2}
                />
              </label>
              <label>
                {tr("Культура сейчас", "Азыркы өсүмдүк", "Current crop")} *
                <input
                  name="crop"
                  required={step === 2}
                  maxLength={100}
                  pattern=".*\S.*"
                />
              </label>
              <label>
                {tr("Прошлая культура", "Мурунку өсүмдүк", "Previous crop")}
                <input name="previous" maxLength={100} />
              </label>
              <label>
                {tr("Планируете сеять", "Эгилүүчү өсүмдүк", "Planned crop")}
                <input name="next" maxLength={100} />
              </label>
            </div>
          </div>
          <div hidden={step !== 3}>
            <div className="region-controls">
              <label>
                {tr("Имя", "Аты", "Name")}
                <input name="contact" autoComplete="name" maxLength={120} />
              </label>
              <label>
                {t.phone} *
                <input
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  required={step === 3}
                  pattern={String.raw`[+]?(?:[ \(\)\-]*[0-9]){7,15}[ \(\)\-]*`}
                  title={tr("Введите от 7 до 15 цифр","7–15 сан жазыңыз","Enter 7 to 15 digits")}
                  maxLength={24}
                />
              </label>
              <label>
                {tr("Удобные даты", "Ыңгайлуу күндөр", "Preferred dates")}
                <input name="dates" maxLength={150} />
              </label>
              <label>
                {tr("Комментарий", "Кошумча маалымат", "Comment")}
                <input name="comment" maxLength={500} />
              </label>
            </div>
            <label>
              <input type="checkbox" name="consent" />{" "}
              {tr(
                "Согласен на обработку данных для заявки",
                "Арыз үчүн маалыматты иштетүүгө макулмун",
                "I consent to processing my request data",
              )}
            </label>
          </div>
          {state && <p role="alert">{t[state]}</p>}
          {state==="unavailable"&&<Link href="/my-requests" target="_blank">{tr("Проверить, принята ли заявка","Арыз кабыл алынганын текшерүү","Check if the request was received")}</Link>}
          {step > 1 && (
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => setStep(step - 1)}
            >
              {tr("Назад", "Артка", "Back")}
            </button>
          )}
          <button disabled={busy} className="button button-primary">
            {busy
              ? "…"
              : step < 3
                ? tr("Далее", "Кийинки", "Next")
                : state === "unavailable"
                  ? tr("Повторить", "Кайталоо", "Retry")
                  : t.send}
          </button>
        </form>
      )}
    </section>
  );
}
