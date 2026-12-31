"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Role } from "@/domain";
import type { Language } from "@/locales/messages";

type Preferences = {
  hydrated: boolean;
  signedIn: boolean;
  role: Role;
  organizationId: string;
  theme: "light" | "dark";
  language: Language;
  collapsed: boolean;
  territory: { region: string; district: string; village: string };
  setTerritory: (territory: Preferences["territory"]) => void;
  signIn: (role: Role, organizationId: string) => void;
  signOut: () => void;
  setRole: (role: Role) => void;
  setOrganization: (organizationId: string) => void;
  setLanguage: (language: Language) => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
};

export const useSettings = create<Preferences>()(
  persist(
    (set) => ({
      hydrated: false,
      signedIn: false,
      role: "organization-admin",
      organizationId: "org-chuy",
      theme: "light",
      language: "ru",
      collapsed: false,
      territory: { region: "", district: "", village: "" },
      setTerritory: (territory) => set({ territory }),
      signIn: (role, organizationId) =>
        set({ signedIn: true, role, organizationId }),
      signOut: () => set({ signedIn: false }),
      setRole: (role) => set({ role }),
      setOrganization: (organizationId) => set({ organizationId }),
      setLanguage: (language) => set({ language }),
      toggleTheme: () =>
        set(({ theme }) => ({ theme: theme === "dark" ? "light" : "dark" })),
      toggleSidebar: () => set(({ collapsed }) => ({ collapsed: !collapsed })),
    }),
    {
      name: "agroscan-settings-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      onRehydrateStorage: () => () => useSettings.setState({ hydrated: true }),
      partialize: ({
        signedIn,
        role,
        organizationId,
        theme,
        language,
        collapsed,
        territory,
      }) => ({
        signedIn,
        role,
        organizationId,
        theme,
        language,
        collapsed,
        territory,
      }),
    },
  ),
);
