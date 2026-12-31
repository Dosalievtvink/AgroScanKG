import {
  GraduationCap,
  ClipboardCheck,
  FileUp,
  FileText,
  FlaskConical,
  LayoutGrid,
  Map,
  MapPinned,
  Microscope,
  Sprout,
  ReceiptText,
  UsersRound,
} from "lucide-react";
import type { EntityKind } from "@/domain";

export const sections = [
  {
    key: "workspace",
    items: [
      { label: "dashboard", href: "/dashboard", icon: LayoutGrid },
      { label: "regionSelection", href: "/regions", icon: MapPinned },
      { label: "fields", href: "/fields", kind: "fields", icon: Map },
      { label: "gis", href: "/gis", kind: "fields", icon: MapPinned },
      { label: "training", href: "/training", icon: GraduationCap },
    ],
  },
  {
    key: "laboratory",
    items: [
      { label: "dispatch", href: "/work/dispatch", icon: MapPinned },
      {
        label: "laboratoryOverview",
        href: "/laboratory",
        kind: "samples",
        icon: Microscope,
      },
      {
        label: "samples",
        href: "/laboratory/samples",
        kind: "samples",
        icon: FlaskConical,
      },
      {
        label: "qualityControl",
        href: "/laboratory/quality-control",
        kind: "samples",
        icon: ClipboardCheck,
      },
      {
        label: "measurementImport",
        href: "/laboratory/import",
        kind: "samples",
        icon: FileUp,
      },
    ],
  },
  {
    key: "analytics",
    items: [
      { label: "fertilizers", href: "/fertilizers", icon: Sprout },
      { label: "reports", href: "/reports", icon: FileText },
    ],
  },
  {
    key: "business",
    items: [
      {
        label: "customers",
        href: "/customers",
        kind: "customers",
        icon: UsersRound,
      },
      { label: "orders", href: "/orders", kind: "orders", icon: ReceiptText },
    ],
  },
] as const;

export const recordPaths: Record<EntityKind, string> = {
  farms: "/farms",
  fields: "/fields",
  samples: "/laboratory/samples",
  customers: "/customers",
  orders: "/orders",
};

export const isActive = (pathname: string, href: string) =>
  pathname === href ||
  (href !== "/laboratory" && pathname.startsWith(href + "/")) ||
  (href === "/laboratory/samples" && pathname.startsWith("/sampling"));
