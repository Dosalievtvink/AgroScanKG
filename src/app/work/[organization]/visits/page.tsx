import { districtName } from "@/features/regions/catalog";
import { cancelRequest } from "@/app/my-requests/cancel";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireWorkSession } from "@/server/work-access";
import { withTransaction } from "@/server/database";
import { updateVisit } from "./actions";
export default async function Visits({
  params,
  searchParams,
}: {
  searchParams: Promise<{ district?: string; date?: string; status?: string }>;
  params: Promise<{ organization: string }>;
}) {
  const filter = await searchParams;
  const { organization } = await params;
  const { user } = await requireWorkSession();
  if (!z.uuid().safeParse(organization).success) notFound();
  const data = await withTransaction(async (db) => {
    const {
      rows: [m],
    } = await db.query(
      "SELECT role FROM agroscan.memberships WHERE organization_id=$1 AND identity_subject=$2 FOR SHARE",
      [organization, user.id],
    );
    if (
      !m ||
      !["organization-admin", "super-admin", "field-specialist"].includes(
        m.role,
      )
    )
      return null;
    const admin = m.role !== "field-specialist";
    const { rows } = await db.query(
      `SELECT (r.created_at AT TIME ZONE 'Asia/Bishkek')::date::text submitted,f.name,r.details,r.district,f.area_ha,ST_X(r.location) lon,ST_Y(r.location) lat,r.field_id,r.phone,r.village_name,r.specialist,r.visit_date::text AS day FROM agroscan.analysis_requests r JOIN agroscan.fields f ON (f.organization_id,f.id)=(r.organization_id,r.field_id) WHERE r.organization_id=$1 AND r.cancellation IS NULL AND ($2::boolean OR r.specialist=$3) AND NOT EXISTS(SELECT 1 FROM agroscan.samples s WHERE s.organization_id=r.organization_id AND s.field_id=r.field_id AND s.control_kind IS NULL AND s.status<>'rejected') ORDER BY r.visit_date,r.created_at`,
      [organization, admin, user.id],
    );
    const people = admin
      ? (
          await db.query(
            `SELECT u.id,u.name FROM agroscan_auth."user" u JOIN agroscan.memberships m ON m.identity_subject=u.id WHERE m.organization_id=$1 AND m.role='field-specialist' ORDER BY u.name`,
            [organization],
          )
        ).rows
      : [];
    return { rows, admin, people };
  });
  if (!data) notFound();
  const rows = data.rows.filter(
    (r) =>
      (!filter.district || r.district === filter.district) &&
      (!filter.date || r.submitted === filter.date) &&
      (!filter.status || filter.status === (r.day ? "assigned" : "new")),
  );
  return (
    <main className="workspace-content">
      <h1>Выезды</h1>
      <form className="region-controls">
        <label>
          Район
          <select name="district" defaultValue={filter.district}>
            <option value="">Все</option>
            {Array.from(new Set<string>(data.rows.map((r) => r.district)))
              .sort()
              .map((d) => (
                <option key={d} value={d}>
                  {districtName(d, "ru")}
                </option>
              ))}
          </select>
        </label>
        <label>
          Дата заявки
          <input type="date" name="date" defaultValue={filter.date} />
        </label>
        <label>
          Статус
          <select name="status" defaultValue={filter.status}>
            <option value="">Все</option>
            <option value="new">Новые</option>
            <option value="assigned">Назначены</option>
          </select>
        </label>
        <button className="button button-secondary">Показать</button>
      </form>
      {!rows.length && <p>Нет ожидающих выездов.</p>}
      {rows.map((row) => (
        <section className="panel region-panel" key={row.field_id}>
          <form
            className="advice"
            action={updateVisit.bind(
              null,
              organization,
              row.field_id,
              data.admin ? "assign" : "collect",
            )}
          >
            <h2>{row.name}</h2>
            <p>
              {row.details.crop} · {Number(row.area_ha)} га ·{" "}
              {row.details.contact}
            </p>
            <p>
              {row.details.dates} {row.details.comment}
            </p>
            <details>
              <summary>Подробнее</summary>
              {row.lat != null && (
                <p>
                  {row.lat}, {row.lon}
                </p>
              )}
              <p>
                {row.details.previous} → {row.details.crop} → {row.details.next}
              </p>
            </details>
            <p>
              {districtName(row.district, "ru")} · {row.village_name} ·{" "}
              {row.phone} · {row.day}
            </p>
            {data.admin && (
              <>
                <label>
                  Дата{" "}
                  <input
                    type="date"
                    name="day"
                    defaultValue={row.day ?? ""}
                    required
                  />
                </label>
                <label>
                  Специалист{" "}
                  <select
                    name="specialist"
                    required
                    defaultValue={row.specialist ?? ""}
                  >
                    <option value="">Выберите</option>
                    {data.people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <button className="button button-primary">
              {data.admin ? "Назначить выезд" : "Отметить взятие пробы"}
            </button>
          </form>
          {data.admin && (
            <details>
              <summary>Отменить заявку</summary>
              <form
                className="advice"
                action={cancelRequest.bind(null, row.field_id, organization)}
              >
                <input
                  name="reason"
                  placeholder="Причина"
                  maxLength={500}
                  required
                />
                <button className="button button-secondary">
                  Подтвердить отмену
                </button>
              </form>
            </details>
          )}
        </section>
      ))}
    </main>
  );
}
