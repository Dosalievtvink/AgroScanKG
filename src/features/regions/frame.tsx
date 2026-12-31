"use client";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import {
  ChevronDown,
  Globe2,
  LogOut,
  ClipboardList,
  LandPlot,
} from "lucide-react";
import { usePathname } from "next/navigation";
import styles from "./header.module.css";
import { useWorkSession, WorkSignOut } from "@/features/work/session-form";
import { Brand } from "@/components/brand";

import { useSettings } from "@/providers/settings";
import { choose } from "@/locales/messages";
import { RegionBackdrop } from "./backdrop";
export function RegionFrame({ children }: { children: ReactNode }) {
  const { data } = useWorkSession();
  const name = data?.user.name.trim();
  const initials = name
    ?.split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
  const path = usePathname();
  const toggle = useRef<HTMLButtonElement>(null);
  const { language, setLanguage } = useSettings();
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  return (
    <div className="region-public">
      <RegionBackdrop />
      <header className={"region-header " + styles.header}>
        <Link href="/">
          <Brand />
        </Link>
        <nav className={styles.nav}>
          <Link
            href="/regions"
            aria-current={path.startsWith("/regions") ? "page" : undefined}
          >
            {t("Заказать анализ", "Талдоо заказ кылуу", "Order analysis")}
          </Link>
          <Link
            href="/my-requests"
            aria-current={path.startsWith("/my-requests") ? "page" : undefined}
          >
            {t("Мои заявки", "Менин арыздарым", "My requests")}
          </Link>
          <Link
            href="/my-fields"
            aria-current={path.startsWith("/my-fields") ? "page" : undefined}
          >
            {t("Мои поля", "Менин талааларым", "My fields")}
          </Link>
          <Link href="/#help">{t("Помощь", "Жардам", "Help")}</Link>
        </nav>
        <div className={styles.tools}>
          <label className={styles.locale}>
            <Globe2 size={16} />
            {language.toUpperCase()}
            <ChevronDown size={13} />
            <select
              aria-label="Язык / Тил / Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
            >
              <option value="ru">RU</option>
              <option value="ky">KY</option>
              <option value="en">EN</option>
            </select>
          </label>
          {name && (
            <>
              <button
                type="button"
                ref={toggle}
                popoverTarget="account-panel"
                className={styles.trigger}
                aria-label={t("Мой профиль", "Профилим", "My profile")}
              >
                <span>{initials}</span>
                <ChevronDown size={15} />
              </button>
              <div
                id="account-panel"
                popover="auto"
                className={styles.panel}
                onBeforeToggle={(e) => {
                  if (e.newState === "open" && toggle.current) {
                    const rect = toggle.current.getBoundingClientRect();
                    e.currentTarget.style.top = rect.bottom + 10 + "px";
                    e.currentTarget.style.right =
                      Math.max(12, window.innerWidth - rect.right) + "px";
                  }
                }}
              >
                <div className={styles.identity}>
                  <span>{initials}</span>
                  <strong>{name}</strong>
                </div>
                <Link href="/my-requests">
                  <ClipboardList size={17} />
                  {t("Мои заявки", "Менин арыздарым", "My requests")}
                </Link>
                <Link href="/my-fields">
                  <LandPlot size={17} />
                  {t("Мои поля", "Менин талааларым", "My fields")}
                </Link>
                <Link href="/work/password">{t("Сменить пароль","Сырсөздү өзгөртүү","Change password")}</Link>
                <div className={styles.exit}>
                  <LogOut size={17} />
                  <WorkSignOut />
                </div>
              </div>
            </>
          )}
        </div>
      </header>
      <main className="workspace-content">{children}</main>
    </div>
  );
}
