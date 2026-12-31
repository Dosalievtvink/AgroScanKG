import { RecordsPage } from "@/features/records/records-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RecordsPage kind="customers" id={id} />;
}
