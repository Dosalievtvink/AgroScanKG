import { RequestView } from "@/features/regions/requests";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ownRequests } from "@/server/own-requests";
import { RegionFrame } from "@/features/regions/frame";

export default async function RequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [request] = await ownRequests(id);
  if (!request) notFound();
  return (
    <RegionFrame>
      <RequestView rows={[request]} detail />
    </RegionFrame>
  );
}
