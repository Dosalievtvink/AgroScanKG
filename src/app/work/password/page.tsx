import { requireWorkSession } from "@/server/work-access";
import { RegionFrame } from "@/features/regions/frame";
import { PasswordForm } from "@/features/work/session-form";
import styles from "@/features/work/work.module.css";

export default async function PasswordPage() {
  await requireWorkSession();
  return (
    <RegionFrame>
      <section
        className={"panel " + styles.authCard}
        style={{ margin: "24px auto" }}
      >
        <PasswordForm />
      </section>
    </RegionFrame>
  );
}
