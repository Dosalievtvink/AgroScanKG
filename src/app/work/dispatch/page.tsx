import Link from "next/link";
import { redirect } from "next/navigation";
import { currentWorkSession, listMemberships } from "@/server/work-access";
import { canDispatch } from "@/domain/dispatch";
import styles from "@/features/work/work.module.css";
export default async function DispatchHome() {
  const session = await currentWorkSession();
  if (!session) redirect("/work/login?dispatch=1");
  const orgs = (await listMemberships(session.user.id)).filter((m) =>
    canDispatch(m.role),
  );
  if (orgs.length === 1) redirect(`/work/${orgs[0].id}/${orgs[0].role === "field-specialist" ? "visits" : "dispatch"}`);
  return (
    <main className={styles.work}>
      <h1>Очередь выездов</h1>
      {orgs.map((o) => (
        <Link key={o.id} href={`/work/${o.id}/${o.role === "field-specialist" ? "visits" : "dispatch"}`}>
          {o.name}
        </Link>
      ))}
      {!orgs.length && (
        <p>Для просмотра очереди нужен доступ сотрудника лаборатории.</p>
      )}
      <Link href="/regions">Выбор региона</Link>
    </main>
  );
}
