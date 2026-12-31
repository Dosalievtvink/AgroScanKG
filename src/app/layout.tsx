import type { Metadata } from "next";
import type { ReactNode } from "react";

import "@fontsource-variable/manrope";
import "./globals.css";
import ClientProviders from "@/providers/client";

export const metadata: Metadata = {
  title: { default: "AgroScanKG", template: "%s · AgroScanKG" },
  description: "Рабочая платформа агрохимического обследования AgroScanKG.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <ClientProviders>{children}</ClientProviders>
      </body>
    </html>
  );
}
