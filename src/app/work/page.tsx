import Link from "next/link";
import { Brand } from "@/components/brand";
import { WorkSignOut } from "@/features/work/session-form";
import styles from "@/features/work/work.module.css";
import { listMemberships, requireWorkSession } from "@/server/work-access";

export const dynamic = "force-dynamic";

export default async function WorkHome() {
  const { user } = await requireWorkSession();
  const memberships = await listMemberships(user.id);
  return (
    <main className={styles.work}>
      <header className={styles.header}>
        <Brand />
        <Link href="/work/password">Сменить пароль</Link>
        <WorkSignOut />
      </header>
      <h1>Рабочие организации</h1>
      <Link href="/regions" className="button button-primary">
        Выбрать регион и подать заявку на анализ
      </Link>
      {memberships.length ? (
        <ul className={styles.organizations}>
          {memberships.map((membership) => (
            <li key={membership.id}>
              <Link className="panel" href={"/work/" + membership.id}>
                {membership.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>У этой учётной записи пока нет доступа к организации.</p>
      )}
    </main>
  );
}
