"use client";

import {
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Globe2,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  Plus,
  Sun,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import {
  can,
  canReadFieldReports,
  canWriteMeasurements,
  organizations,
  roles,
  type Role,
} from "@/domain";
import {
  choose,
  languages,
  messages,
  roleLabel,
  type Language,
} from "@/locales/messages";
import { useSettings } from "@/providers/settings";
import { canDispatch } from "@/domain/dispatch";
import { RegionBackdrop } from "@/features/regions/backdrop";
import { Brand } from "@/components/brand";
import { GlobalSearch } from "./search";
import { isActive, sections } from "./navigation";

function closeTopMenu(select: HTMLSelectElement) {
  const menu = select.closest("details");
  if (!menu) return;
  menu.open = false;
  menu.querySelector("summary")?.focus({ preventScroll: true });
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const {
    hydrated,
    signedIn,
    role,
    organizationId,
    theme,
    language,
    collapsed,
  } = useSettings();
  const {
    signOut,
    setRole,
    setOrganization,
    setLanguage,
    toggleTheme,
    toggleSidebar,
  } = useSettings.getState();
  const router = useRouter();
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const t = messages[language];
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const org = organizations.find(
    (organization) => organization.id === organizationId,
  );
  const current = sections
    .flatMap(({ items }) => [...items])
    .find((item) => isActive(pathname, item.href));

  useEffect(() => {
    if (hydrated && !signedIn) router.replace("/login");
  }, [hydrated, signedIn, router]);

  if (!hydrated || !signedIn)
    return (
      <div className="full-loading" role="status">
        <Brand />
        <span>{t.loading}</span>
      </div>
    );

  function navigation() {
    return sections.map((section) => {
      const items = section.items.filter((item) => {
        if (item.label === "dispatch") return canDispatch(role);
        if (item.label === "reports") return canReadFieldReports(role);
        if (item.label === "measurementImport")
          return canWriteMeasurements(role, "received");
        return !("kind" in item) || can(role, item.kind, "read");
      });
      if (!items.length) return null;
      return (
        <div className="nav-section" key={section.key}>
          <p className="nav-section-label">{t[section.key]}</p>
          {items.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="nav-link"
                data-active={active}
                aria-current={active ? "page" : undefined}
                title={t[item.label]}
                onClick={() => drawer.current?.close()}
              >
                <item.icon size={18} strokeWidth={1.8} aria-hidden />
                <span>{t[item.label]}</span>
              </Link>
            );
          })}
        </div>
      );
    });
  }

  return (
    <div className="workspace" data-collapsed={collapsed}>
      <a className="skip-link" href="#workspace-content">
        {local("К содержимому", "Мазмунга өтүү", "Skip to content")}
      </a>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Link href="/dashboard">
            <Brand compact={collapsed} />
          </Link>
        </div>
        <nav className="primary-nav" aria-label={t.menu}>
          {navigation()}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-mode">
            <CircleHelp size={17} aria-hidden />
            <span>
              {t.demo}
              <small>
                {local(
                  "Данные хранятся в браузере",
                  "Маалымат браузерде сакталат",
                  "Data stored in this browser",
                )}
              </small>
            </span>
          </div>
          <button
            type="button"
            className="nav-link collapse-button"
            onClick={toggleSidebar}
            aria-label={local(
              "Свернуть или раскрыть меню",
              "Менюну жыйноо же ачуу",
              "Toggle sidebar",
            )}
            aria-expanded={!collapsed}
          >
            <PanelLeftClose size={18} aria-hidden />
            <span>
              {local("Свернуть меню", "Менюну жыйноо", "Collapse sidebar")}
            </span>
          </button>
        </div>
      </aside>
      <dialog ref={drawer} className="mobile-drawer" aria-label={t.menu}>
        <div className="drawer-heading">
          <Brand />
          <button
            className="icon-button"
            aria-label={local("Закрыть меню", "Менюну жабуу", "Close menu")}
            onClick={() => drawer.current?.close()}
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        <nav className="primary-nav" aria-label={t.menu}>
          {navigation()}
        </nav>
      </dialog>
      <div className="workspace-body">
        <RegionBackdrop />
        <header className="topbar">
          <button
            type="button"
            className="icon-button menu-trigger"
            aria-label={t.menu}
            onClick={() => drawer.current?.showModal()}
          >
            <Menu size={21} aria-hidden />
          </button>
          <nav
            className="breadcrumb"
            aria-label={local("Расположение", "Жайгашкан жер", "Breadcrumb")}
          >
            <Link href="/dashboard">{t.workspace}</Link>
            <ChevronRight size={14} aria-hidden />
            <span>{current ? t[current.label] : t.dashboard}</span>
          </nav>
          <div className="topbar-actions">
            <GlobalSearch />
            <span className="connection" title={online ? t.online : t.offline}>
              <i data-online={online} />
              {online ? t.online : t.offline}
            </span>
            <details name="workspace-menu" className="top-menu org-menu">
              <summary aria-label={t.organization}>
                <span>{org?.name ?? t.organization}</span>
                <ChevronDown size={13} aria-hidden />
              </summary>
              <div className="top-menu-panel">
                <label>
                  {t.organization}
                  <select
                    aria-label={t.organization}
                    value={organizationId}
                    onChange={(event) => {
                      closeTopMenu(event.currentTarget);
                      setOrganization(event.currentTarget.value);
                    }}
                  >
                    {organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
            <button
              className="icon-button theme-button"
              onClick={toggleTheme}
              aria-label={t.theme}
              title={t.theme}
            >
              {theme === "dark" ? (
                <Sun size={18} aria-hidden />
              ) : (
                <Moon size={18} aria-hidden />
              )}
            </button>
            <details name="workspace-menu" className="top-menu language-menu">
              <summary aria-label={t.language} title={t.language}>
                <Globe2 size={17} aria-hidden />
                <span>{language.toUpperCase()}</span>
              </summary>
              <div className="top-menu-panel">
                <label>
                  {t.language}
                  <select
                    value={language}
                    aria-label={t.language}
                    onChange={(event) => {
                      closeTopMenu(event.currentTarget);
                      setLanguage(event.currentTarget.value as Language);
                    }}
                  >
                    {Object.entries(languages).map(([key, name]) => (
                      <option key={key} value={key}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
            <details name="workspace-menu" className="top-menu profile-menu">
              <summary
                aria-label={local("Профиль", "Профиль", "Profile")}
                title={roleLabel(role, language)}
              >
                AS
              </summary>
              <div className="top-menu-panel">
                <label>
                  {t.role}
                  <select
                    value={role}
                    aria-label={t.role}
                    onChange={(event) => {
                      closeTopMenu(event.currentTarget);
                      setRole(event.currentTarget.value as Role);
                    }}
                  >
                    {roles.map((option) => (
                      <option key={option} value={option}>
                        {roleLabel(option, language)}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="button button-secondary" onClick={signOut}>
                  <LogOut size={16} aria-hidden />
                  {t.signOut}
                </button>
              </div>
            </details>
            {can(role, "samples", "create") && (
              <Link
                className="button button-primary desktop-create"
                href="/sampling/new"
              >
                <Plus size={17} aria-hidden />
                {t.newSample}
              </Link>
            )}
          </div>
        </header>
        <main
          id="workspace-content"
          tabIndex={-1}
          className="workspace-content"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
