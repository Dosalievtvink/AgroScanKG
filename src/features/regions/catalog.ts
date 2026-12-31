import { z } from "zod";
import raw from "./villages.json";
import type { Language } from "@/locales/messages";
export const regions = [
  ["Chui", "Чуй", "Чүй", "Chuy"],
  ["Naryn", "Нарын", "Нарын", "Naryn"],
  ["Talas", "Талас", "Талас", "Talas"],
  ["Issyk-Kul", "Иссык-Куль", "Ысык-Көл", "Issyk-Kul"],
  ["Osh", "Ош", "Ош", "Osh"],
  ["Jalal-Abad", "Джалал-Абад", "Жалал-Абад", "Jalal-Abad"],
  ["Batken", "Баткен", "Баткен", "Batken"],
] as const;
export type RegionId = (typeof regions)[number][0];
export type Village = [
  id: string,
  ru: string,
  ky: string,
  en: string,
  longitude: number,
  latitude: number,
];
const villageSchema = z.tuple([
  z.string(),
  z.string(),
  z.string(),
  z.string(),
  z.number(),
  z.number(),
]);
const catalog = z
  .record(
    z.enum(regions.map((r) => r[0])),
    z.record(z.string(), z.array(villageSchema)),
  )
  .parse(raw);
const districtNames: Record<string, string> = {
  Alamudun: "Аламудун",
  Chui: "Чуй",
  Jaiyl: "Жайыл",
  Kemin: "Кемин",
  Moscow: "Москва",
  Panfilov: "Панфилов",
  Sokuluk: "Сокулук",
  "Ysyk-Ata": "Ысык-Ата",
  "Ak-Bashy": "Ат-Башы",
  "Ak-Tala": "Ак-Талаа",
  Jumgal: "Жумгал",
  Kochokor: "Кочкор",
  Naryn: "Нарын",
  "Bakai-Ata": "Бакай-Ата",
  "Kara-Buura": "Айтматов",
  Manas: "Манас",
  Talas: "Талас",
  "Ak-Suu": "Ак-Суу",
  "Issyk-Kul": "Ысык-Көл",
  "Jeti-Oguz": "Жети-Өгүз",
  Ton: "Тоң",
  Tup: "Түп",
  Alai: "Алай",
  Aravan: "Араван",
  "Chon-Alai": "Чоң-Алай",
  "Kara-Kulja": "Кара-Кулжа",
  "Kara-Suu": "Кара-Суу",
  Nookat: "Ноокат",
  Uzgen: "Өзгөн",
  Aksy: "Аксы",
  "Ala-Buka": "Ала-Бука",
  "Bazar-Korgon": "Базар-Коргон",
  Chatkal: "Чаткал",
  Nooken: "Ноокен",
  Suzak: "Сузак",
  "Toguz-Toro": "Тогуз-Торо",
  Toktogul: "Токтогул",
  Batken: "Баткен",
  Kadamjai: "Кадамжай",
  Leilek: "Лейлек",
};
export const languageIndex = { ru: 1, ky: 2, en: 3 } as const;
export function districtName(id: string, lang: Language) {
  return lang === "en"
    ? id === "Ak-Bashy"
      ? "At-Bashy"
      : id === "Kara-Buura"
        ? "Aitmatov"
        : id
    : (districtNames[id] ?? id);
}
export function regionById(id: string) {
  return regions.find((r) => r[0] === id);
}
export function districts(id: string) {
  const region = regionById(id);
  return region ? Object.keys(catalog[region[0]]).sort() : [];
}
export function villages(region: string, district: string): Village[] {
  const r = regionById(region);
  return r && Object.hasOwn(catalog[r[0]], district)
    ? catalog[r[0]][district]
    : [];
}
export function findVillage(region: string, district: string, id: string) {
  return villages(region, district).find((v) => v[0] === id);
}
