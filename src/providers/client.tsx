"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useSettings } from "./settings";

export default function ClientProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { networkMode: "always", retry: false, staleTime: 15_000 },
          mutations: { networkMode: "always" },
        },
      }),
  );
  const { theme, language } = useSettings();
  useEffect(() => {
    void useSettings.persist.rehydrate();
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = language;
  }, [theme, language]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
