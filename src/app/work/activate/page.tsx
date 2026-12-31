import Link from "next/link";
import { Brand } from "@/components/brand";
import { WorkActivation } from "@/features/work/session-form";
import styles from "@/features/work/work.module.css";
import { workAuthEnabled } from "@/server/auth";

export const dynamic = "force-dynamic";

export default function ActivateWork() {
  return (
    <main className={styles.authPage}>
      <article className={"panel " + styles.authCard}>
        <Brand />
        <h1>Активация доступа</h1>
        <p>Создайте учётную запись по приглашению организации.</p>
        <WorkActivation enabled={workAuthEnabled()} />
        <Link href="/work/login">К рабочему входу</Link>
      </article>
    </main>
  );
}
