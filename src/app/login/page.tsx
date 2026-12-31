"use client";

import { ArrowRight, Globe2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { organizations, roles, type Role } from "@/domain";
import { Brand } from "@/components/brand";
import {
  choose,
  languages,
  messages,
  roleLabel,
  type Language,
} from "@/locales/messages";
import { useSettings } from "@/providers/settings";

export default function Login() {
  const router = useRouter();
  const { hydrated, language, setLanguage, signIn } = useSettings();
  const [role, setRole] = useState<Role>("organization-admin");
  const [organizationId, setOrganizationId] = useState("org-chuy");
  const t = messages[language];
  const local = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);

  function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    signIn(role, organizationId);
    router.replace("/dashboard");
  }

  return (
    <main className="login-layout">
      <section className="login-landscape">
        <Brand />
        <div>
          <h1>
            {local(
              "От анализа почвы к решениям для поля",
              "Топуракты талдоодон талаа үчүн чечимдерге",
              "From soil analysis to field decisions",
            )}
          </h1>
          <p>
            {local(
              "Хозяйства, образцы и лабораторные данные в одном рабочем пространстве.",
              "Чарбалар, үлгүлөр жана лабораториялык маалыматтар бир жерде.",
              "Farms, samples, and laboratory data in one workspace.",
            )}
          </p>
        </div>
      </section>
      <section className="login-main">
        <label className="login-language">
          <Globe2 size={17} aria-hidden />
          <select
            aria-label={t.language}
            value={language}
            onChange={(event) => setLanguage(event.target.value as Language)}
          >
            {Object.entries(languages).map(([key, value]) => (
              <option value={key} key={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <form className="login-form" onSubmit={enter}>
          <Brand />
          <h2>
            {local(
              "Вход в платформу",
              "Платформага кирүү",
              "Sign in to the platform",
            )}
          </h2>
          <p>
            {local(
              "Выберите организацию и роль для демонстрационного входа.",
              "Демо кирүү үчүн уюмду жана ролду тандаңыз.",
              "Choose an organization and role to enter the demo workspace.",
            )}
          </p>
          <label>
            {t.organization}
            <select
              value={organizationId}
              onChange={(event) => setOrganizationId(event.target.value)}
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.role}
            <select
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
            >
              {roles.map((option) => (
                <option key={option} value={option}>
                  {roleLabel(option, language)}
                </option>
              ))}
            </select>
          </label>
          <button className="button button-primary" disabled={!hydrated}>
            {local("Войти в демо", "Демого кирүү", "Enter demo")}
            <ArrowRight size={19} aria-hidden />
          </button>
          <small>
            <ShieldCheck size={16} aria-hidden />
            {local(
              "Данные сохраняются в этом браузере",
              "Маалымат ушул браузерде сакталат",
              "Data stays in this browser",
            )}
          </small>
          <Link className="button button-secondary" href="/work/login">
            {local("Рабочий вход", "Жумуш үчүн кирүү", "Work sign-in")}
          </Link>
        </form>
      </section>
    </main>
  );
}
