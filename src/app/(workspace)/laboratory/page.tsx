import type { Metadata } from "next";
import { LaboratoryOverview } from "@/features/laboratory-overview/laboratory-overview";

export const metadata: Metadata = { title: "Лаборатория" };

export default function LaboratoryPage() {
  return <LaboratoryOverview />;
}
