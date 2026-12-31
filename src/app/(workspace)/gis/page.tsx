import type { Metadata } from "next";
import { GisWorkspace } from "@/features/gis/workspace";

export const metadata: Metadata = { title: "GIS-карта" };

export default async function GisPage({
  searchParams,
}: {
  searchParams: Promise<{ field?: string | string[] }>;
}) {
  const { field } = await searchParams;
  return (
    <GisWorkspace fieldId={typeof field === "string" ? field : undefined} />
  );
}
