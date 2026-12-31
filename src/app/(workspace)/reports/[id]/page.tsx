import { ReportDetailPage } from "@/features/reports/report-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ReportDetailPage id={(await params).id} />;
}
