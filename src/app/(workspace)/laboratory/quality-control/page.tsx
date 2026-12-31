import type { Metadata } from "next";
import { LaboratoryOverview } from "@/features/laboratory-overview/laboratory-overview";

export const metadata: Metadata = { title: "Контроль качества" };

export default function QualityControlPage() {
  return <LaboratoryOverview quality />;
}
