"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QrAccess } from "@/components/qr-access";
import { useSettings } from "@/providers/settings";
import styles from "./showcase.module.css";

const steps = [
  [
    "/sampling",
    "Регистрация пробы",
    "Нажмите «Новый образец», выберите поле и укажите координаты точки отбора.",
  ],
  [
    "/laboratory",
    "Лаборатория",
    "Откройте пробу в очереди. В карточке хранится история измерений и проверки.",
  ],
  [
    "/gis?field=field-1",
    "GIS-карта",
    "Посмотрите контур поля и точки отбора. Фильтр показателя переключает утверждённые измерения.",
  ],
  [
    "/fields/field-1",
    "Работа агронома",
    "В карточке поля собраны границы, связанные пробы и утверждённые анализы.",
  ],
  [
    "/fields/field-1#field-recommendations",
    "Рекомендации",
    "Здесь агроном сохраняет черновик заключения и утверждает рекомендации для отчёта.",
  ],
  [
    "/reports",
    "Итоговый отчёт",
    "Откройте готовый отчёт или сформируйте его по полю с утверждёнными результатами.",
  ],
] as const;

export function Showcase() {
  const router = useRouter();
  const pathname = usePathname();
  const signedIn = useSettings((s) => s.signedIn);
  const signIn = useSettings((s) => s.signIn);
  const menu = useRef<HTMLDetailsElement>(null);
  const [presenting, setPresenting] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const showing = presenting && !pathname.startsWith("/work");

  useEffect(() => {
    document.documentElement.toggleAttribute(
      "data-showcase-presentation",
      showing,
    );
    return () =>
      document.documentElement.removeAttribute("data-showcase-presentation");
  }, [showing]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setPresenting(false);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  function closeMenu() {
    if (menu.current) menu.current.open = false;
  }

  function togglePresentation() {
    closeMenu();
    if (showing) {
      setPresenting(false);
      if (document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (!signedIn) signIn("viewer", "org-chuy");
    if (
      !signedIn ||
      pathname === "/guest" ||
      pathname === "/login" ||
      pathname.startsWith("/work")
    )
      router.push("/dashboard");
    setPresenting(true);
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }

  function showStep(index: number) {
    setStep(index);
    router.push(steps[index][0]);
  }

  function startTour() {
    closeMenu();
    signIn("organization-admin", "org-chuy");
    showStep(0);
  }

  return (
    <>
      <div className={styles.clearance} aria-hidden="true" />
      <aside className={styles.dock} aria-label="AgroScanKG Showcase">
        {step !== null && !pathname.startsWith("/work") && (
          <section
            className={`panel ${styles.tour}`}
            aria-label="Как это работает"
            aria-live="polite"
          >
            <small>
              {step + 1} / {steps.length}
            </small>
            <h2>{steps[step][1]}</h2>
            <p>{steps[step][2]}</p>
            <div className={styles.actions}>
              <button
                type="button"
                className="button button-secondary"
                disabled={step === 0}
                onClick={() => showStep(step - 1)}
              >
                Назад
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() =>
                  step === steps.length - 1 ? setStep(null) : showStep(step + 1)
                }
              >
                {step === steps.length - 1 ? "Готово" : "Далее"}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setStep(null)}
              >
                Пропустить
              </button>
            </div>
          </section>
        )}
        {showing && (
          <nav
            className={`panel ${styles.shortcuts}`}
            aria-label="Режим презентации"
          >
            <Link href="/gis">GIS</Link>
            <Link href="/laboratory">Лаборатория</Link>
            <Link href="/reports">Отчёты</Link>
            <button type="button" onClick={togglePresentation}>
              Выйти
            </button>
          </nav>
        )}
        <div className={styles.controls}>
          <details ref={menu} className={styles.menu}>
            <summary className="button button-secondary">
              AgroScanKG Showcase
            </summary>
            <div className={`panel ${styles.choices}`}>
              <Link
                href="/guest"
                onClick={() => {
                  closeMenu();
                  setStep(null);
                }}
              >
                Гостевой режим
              </Link>
              <button type="button" onClick={togglePresentation}>
                {showing ? "Выйти из режима презентации" : "Режим презентации"}
              </button>
              <button type="button" onClick={startTour}>
                Как это работает
              </button>
            </div>
          </details>
          <QrAccess />
        </div>
      </aside>
    </>
  );
}
