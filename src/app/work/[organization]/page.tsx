import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { can, canReadFieldReports, roles } from "@/domain";
import { WorkRecordForm } from "@/features/work/record-forms";
import { WorkInvitationForm } from "@/features/work/quality-forms";
import { canIssueWorkInvite } from "@/domain/work-quality";
import { WorkSignOut } from "@/features/work/session-form";
import styles from "@/features/work/work.module.css";
import { withTransaction } from "@/server/database";
import { requireWorkSession } from "@/server/work-access";

export const dynamic = "force-dynamic";

const membershipSchema = z.object({
  name: z.string(),
  role: z.enum(roles),
});
type Choice = { id: string; name: string };
type FieldRow = Choice & { code: string; area_ha: string | null; farm: string };

export default async function WorkOrganization({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const session = await requireWorkSession();
  const { organization } = await params;
  if (!z.uuid().safeParse(organization).success) notFound();
  const workspace = await withTransaction(async (db) => {
    const membership = await db.query(
      `SELECT o.name, m.role FROM agroscan.organizations o
       JOIN agroscan.memberships m ON m.organization_id=o.id
       WHERE o.id=$1 AND m.identity_subject=$2 FOR SHARE OF m`,
      [organization, session.user.id],
    );
    const { data: membershipRecord } = membershipSchema.safeParse(
      membership.rows[0],
    );
    if (!membershipRecord || membershipRecord.role === "farmer") return null;
    const { role } = membershipRecord;
    if(role === "field-specialist") redirect(`/work/${organization}/visits`);
    const customers = can(role, "customers", "read")
      ? (
          await db.query<Choice>(
            "SELECT id, name FROM agroscan.customers WHERE organization_id=$1 ORDER BY name,id",
            [organization],
          )
        ).rows
      : [];
    const farms = can(role, "farms", "read")
      ? (
          await db.query<Choice>(
            "SELECT id, name FROM agroscan.farms WHERE organization_id=$1 ORDER BY name,id",
            [organization],
          )
        ).rows
      : [];
    const fields = can(role, "fields", "read")
      ? (
          await db.query<FieldRow>(
            `SELECT f.id, f.code, f.name, f.area_ha::text, a.name AS farm
        FROM agroscan.fields f JOIN agroscan.farms a ON a.organization_id=f.organization_id AND a.id=f.farm_id
        WHERE f.organization_id=$1 AND EXISTS (SELECT 1 FROM agroscan.samples s JOIN agroscan.measurements m ON m.organization_id=s.organization_id AND m.sample_id=s.id AND m.withdrawn_at IS NULL WHERE s.organization_id=f.organization_id AND s.field_id=f.id AND s.control_kind IS NULL AND s.status<>\'rejected\') ORDER BY f.name,f.id`,
            [organization],
          )
        ).rows
      : [];
    return { ...membershipRecord, customers, farms, fields };
  });

  if (!workspace) notFound();
  const { role, customers, farms, fields } = workspace;
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href="/work">Организации</Link>
        {can(role, "samples", "read") && (
          <Link href={"/work/" + organization + "/laboratory"}>
            Лаборатория
          </Link>
        )}
        {canReadFieldReports(role) && (
          <Link href={`/work/${organization}/reports`}>Отчёты</Link>
        )}
        {canReadFieldReports(role) && (
          <Link href={`/work/${organization}/analytics`}>Аналитика</Link>
        )}
        {can(role, "fields", "read") && (
          <Link href={`/work/${organization}/gis`}>GIS-карта</Link>
        )}
        <WorkSignOut />
      </header>
      <div>
        <h1>{workspace.name}</h1>
        <p>Рабочие реестры · PostgreSQL</p>
      </div>
      <div className={styles.records}>
        {can(role, "customers", "read") && (
          <section className={"panel " + styles.recordsPanel}>
            <h2>Клиенты</h2>
            {customers.length ? (
              <ul>
                {customers.map(({ id, name }) => (
                  <li key={id}>{name}</li>
                ))}
              </ul>
            ) : (
              <p>Клиентов пока нет.</p>
            )}
            {can(role, "customers", "create") && (
              <WorkRecordForm organization={organization} kind="customers" />
            )}
          </section>
        )}
        {can(role, "farms", "read") && (
          <section className={"panel " + styles.recordsPanel}>
            <h2>Хозяйства</h2>
            {farms.length ? (
              <ul>
                {farms.map(({ id, name }) => (
                  <li key={id}>{name}</li>
                ))}
              </ul>
            ) : (
              <p>Хозяйств пока нет.</p>
            )}
            {can(role, "farms", "create") && (
              <WorkRecordForm
                organization={organization}
                kind="farms"
                choices={customers}
              />
            )}
          </section>
        )}
        {can(role, "fields", "read") && (
          <section className={"panel " + styles.recordsPanel}>
            <h2>Обследованные поля</h2>
            {fields.length ? (
              <ul>
                {fields.map(({ id, name, code, farm, area_ha }) => (
                  <li key={id}>
                    <Link
                      className={styles.recordLink}
                      href={`/work/${organization}/fields/${id}`}
                    >
                      {name}
                    </Link>
                    <small>
                      {[
                        code,
                        farm,
                        area_ha
                          ? new Intl.NumberFormat("ru-RU").format(
                              Number(area_ha),
                            ) + " га"
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Полей пока нет.</p>
            )}
            {can(role, "fields", "create") && (
              <WorkRecordForm
                organization={organization}
                kind="fields"
                choices={farms}
              />
            )}
          </section>
        )}
      </div>
      {canIssueWorkInvite(role) && (
        <section className={"panel " + styles.recordsPanel}>
          <h2>Сотрудники лаборатории</h2>
          <Link href={`/work/${organization}/visits`}>Назначение выездов</Link>
          <WorkInvitationForm organization={organization} />
        </section>
      )}
    </main>
  );
}
