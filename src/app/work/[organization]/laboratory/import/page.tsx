import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { canImportMeasurements } from "@/domain";
import { WorkMeasurementImport } from "@/features/import/import-page";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession, workMembershipRole } from "@/server/work-access";
import { workInstruments } from "@/server/work-quality-operations";

export default async function WorkImport({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { user } = await requireWorkSession();
  const { organization } = await params;
  if (!z.uuid().safeParse(organization).success) notFound();
  const instruments = await withTransaction(async (db) => {
    const role = await workMembershipRole(db, organization, user.id);
    if (!role || !canImportMeasurements(role)) return null;
    return (await workInstruments(db, organization)).map(
      ({ id, code, name }) => ({ id, code, name }),
    );
  });
  if (!instruments) notFound();
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href={`/work/${organization}/laboratory`}>
          Рабочая лаборатория
        </Link>
      </header>
      <WorkMeasurementImport
        organization={organization}
        actorId={user.id}
        instruments={instruments}
      />
    </main>
  );
}
