"use client";

import { useRouter } from "next/navigation";
import { Brand } from "@/components/brand";
import { useSettings } from "@/providers/settings";

export default function GuestPage() {
  const router = useRouter();
  const signIn = useSettings((s) => s.signIn);
  function open(path: string) {
    signIn("viewer", "org-chuy");
    router.push(path);
  }
  return (
    <main className="full-loading" style={{ padding: "1rem" }}>
      <section
        className="panel"
        style={{
          display: "grid",
          gap: "1rem",
          maxWidth: "38rem",
          padding: "clamp(1rem, 5vw, 2rem)",
        }}
      >
        <Brand />
        <h1
          style={{ color: "var(--ink)", fontSize: "1.55rem", fontWeight: 820 }}
        >
          Гостевой режим
        </h1>
        <p>
          Познакомьтесь с AgroScanKG без регистрации. В гостевом режиме
          используются демонстрационные данные.
        </p>
        <button
          className="button button-primary"
          onClick={() => open("/dashboard")}
        >
          Исследовать платформу
        </button>
        <button
          className="button button-secondary"
          onClick={() => open("/gis?field=field-1")}
        >
          Открыть GIS-карту
        </button>
        <a
          className="button button-secondary"
          href="/showcase/AgroScanKG_Demo.mp4"
        >
          Посмотреть демонстрационный ролик
        </a>
      </section>
    </main>
  );
}
