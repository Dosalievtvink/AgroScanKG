import Link from "next/link";
import { Brand } from "@/components/brand";
import { WorkSignIn } from "@/features/work/session-form";
import styles from "@/features/work/work.module.css";
import { workAuthEnabled } from "@/server/auth";

export default async function WorkLogin({
  searchParams,
}: {
  searchParams: Promise<{
    activated?: string;
    intake?: string;
    dispatch?: string;
    fields?: string;
  }>;
}) {
  const { activated, intake, dispatch, fields } = await searchParams;
  return (
    <main className={styles.authPage}>
      <article className={"panel " + styles.authCard}>
        <Brand />
        <h1>
          {intake === "1" || fields === "1"
            ? "Кабинет заявителя"
            : "Рабочий вход"}
        </h1>
        <p>
          {intake === "1" || fields === "1"
            ? "Войдите или зарегистрируйтесь для подачи заявки в лабораторию."
            : "Вход для сотрудников и администраторов AgroScanKG."}
        </p>
        <WorkSignIn
          fields={fields === "1"}
          dispatch={dispatch === "1"}
          intake={intake === "1" || fields === "1"}
          enabled={workAuthEnabled()}
          activated={activated === "1"}
        />
        <Link href="/login">Перейти в демоверсию</Link>
      </article>
    </main>
  );
}
