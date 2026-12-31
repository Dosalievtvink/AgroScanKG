import type { Metadata } from "next";
import { FertilizerCalculator } from "@/features/fertilizers/calculator";

export const metadata: Metadata = { title: "Удобрения" };
export default function FertilizersPage() {
  return <FertilizerCalculator />;
}
