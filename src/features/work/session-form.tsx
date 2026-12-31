"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { choose } from "@/locales/messages";
import { farmerLogin } from "@/domain/farmer-phone";
import { useSettings } from "@/providers/settings";
import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { activateInvite, type ActionState } from "@/app/work/actions";
import styles from "./work.module.css";

const client = createAuthClient();
export const useWorkSession = client.useSession;
const initial: ActionState = { message: "", ok: false };

export function WorkSignIn({
  enabled,
  activated,
  intake = false,
  dispatch = false,
  fields = false,
}: {
  enabled: boolean;
  activated: boolean;
  intake?: boolean;
  dispatch?: boolean;
  fields?: boolean;
}) {
  const router = useRouter();
  const farmer = intake || fields;
  const hydrated = useSettings((s) => s.hydrated);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const login = String(data.get(farmer ? "phone" : "email")).trim();
      const email = !farmer && login.includes("@") ? login : farmerLogin(login);
      if (!email) {
        setError("Введите номер в формате 0552 123 456");
        return;
      }
      const credentials = {
        email,
        password: String(data.get("password")),
      };
      const result =
        farmer && register
          ? await client.signUp.email({
              ...credentials,
              name: String(data.get("name") || "Фермер"),
            })
          : await client.signIn.email(credentials);
      if (result.error) {
        setError(
          farmer &&
            register &&
            result.error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
            ? "Этот телефон уже зарегистрирован. Войдите с паролем."
            : result.error.status === 429
              ? "Слишком много попыток. Повторите позже."
              : farmer
                ? "Проверьте телефон и пароль."
                : "Вход не выполнен. Проверьте почту и пароль.",
        );
      } else {
        router.replace(
          fields
            ? "/my-fields"
            : intake
              ? new URLSearchParams(location.search).has("requests")
                ? "/my-requests"
                : "/regions"
              : dispatch
                ? "/work/dispatch"
                : "/work",
        );
        router.refresh();
      }
    } catch {
      setError("Вход временно недоступен. Повторите позже.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      method="post"
      onSubmit={(event) => void submit(event)}
      className={styles.form}
    >
      {farmer && (
        <>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setRegister(!register);
              setError("");
            }}
          >
            {register
              ? "Уже есть аккаунт? Войти"
              : "Нет аккаунта? Зарегистрироваться"}
          </button>
          {register && (
            <label>
              Имя для связи
              <input name="name" maxLength={120} autoComplete="name" />
            </label>
          )}
        </>
      )}
      {activated && (
        <p role="status">
          Приглашение принято. Войдите с указанными почтой и паролем.
        </p>
      )}
      {!enabled && <p role="status">Рабочий вход временно недоступен.</p>}
      <label>
        {farmer ? "Телефон" : "Телефон или электронная почта"}
        <input
          name={farmer ? "phone" : "email"}
          type={farmer ? "tel" : "text"}
          autoComplete="username"
          required
          maxLength={254}
        />
      </label>
      <label>
        {register ? "Пароль · минимум 8 символов" : "Пароль"}
        <input
          name="password"
          type="password"
          autoComplete={register ? "new-password" : "current-password"}
          minLength={register ? 8 : undefined}
          required
          maxLength={128}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button
        className="button button-primary"
        disabled={!enabled || !hydrated || busy}
      >
        {register ? "Зарегистрироваться" : "Войти"}
      </button>
    </form>
  );
}

export function WorkActivation({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(activateInvite, initial);
  const code = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const token = window.location.hash.slice(1);
    if (code.current && /^[a-f0-9]{64}$/.test(token)) {
      code.current.value = token;
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
    }
  }, []);
  return (
    <form action={action} className={styles.form}>
      <label>
        Код приглашения
        <input
          ref={code}
          type="password"
          name="token"
          required
          pattern="[a-f0-9]{64}"
          maxLength={64}
          autoComplete="off"
        />
      </label>
      <label>
        Имя
        <input
          name="name"
          autoComplete="name"
          minLength={2}
          maxLength={120}
          required
        />
      </label>
      <label>
        Электронная почта
        <input
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
          required
        />
      </label>
      <label>
        Пароль
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
        />
        <small>Минимум 12 символов</small>
      </label>
      {state.message && <p role="alert">{state.message}</p>}
      <button className="button button-primary" disabled={!enabled || pending}>
        Активировать доступ
      </button>
    </form>
  );
}

export function WorkSignOut() {
  const lang = useSettings((s) => s.language);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function signOut() {
    setBusy(true);
    setError(false);
    try {
      const result = await client.signOut();
      if (result.error) throw new Error("sign out");
      router.replace(
        location.pathname.startsWith("/work") ? "/work/login" : "/",
      );
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        className="button button-secondary"
        disabled={busy}
        onClick={() => void signOut()}
      >
        {busy ? "…" : { ru: "Выйти", ky: "Чыгуу", en: "Sign out" }[lang]}
      </button>
      {error && (
        <p role="alert">
          {
            {
              ru: "Повторите выход",
              ky: "Кайра чыгып көрүңүз",
              en: "Try signing out again",
            }[lang]
          }
        </p>
      )}
    </div>
  );
}

export function PasswordForm() {
  const language = useSettings((s) => s.language);
  const t = (a: string, b: string, c: string) => choose(language, a, b, c);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const values = new FormData(form);
    const currentPassword = String(values.get("currentPassword"));
    const newPassword = String(values.get("newPassword"));
    setDone(false);
    if (currentPassword === newPassword)
      return setMessage(
        t(
          "Выберите другой пароль",
          "Башка сырсөз тандаңыз",
          "Choose a different password",
        ),
      );
    if (newPassword !== values.get("confirm"))
      return setMessage(
        t(
          "Пароли не совпадают",
          "Сырсөздөр дал келбейт",
          "Passwords do not match",
        ),
      );
    setBusy(true);
    setMessage("");
    try {
      const result = await client.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (result.error)
        return setMessage(
          t(
            "Пароль не изменён. Проверьте текущий пароль.",
            "Азыркы сырсөздү текшериңиз.",
            "Password unchanged. Check your current password.",
          ),
        );
      form.reset();
      setDone(true);
      setMessage(
        t(
          "Пароль изменён. Остальные сеансы завершены.",
          "Сырсөз өзгөртүлдү. Башка сеанстар жабылды.",
          "Password changed. Other sessions signed out.",
        ),
      );
    } catch {
      setMessage(
        t(
          "Не удалось подтвердить изменение. Проверьте соединение.",
          "Байланышты текшериңиз.",
          "Change unconfirmed. Check your connection.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form method="post" className={styles.form} onSubmit={submit}>
      <h1>{t("Сменить пароль", "Сырсөздү өзгөртүү", "Change password")}</h1>
      <p>
        {t(
          "После смены пароля потребуется заново войти на других устройствах.",
          "Башка түзмөктөрдө кайра кирүү керек.",
          "You will need to sign in again on other devices.",
        )}
      </p>
      <label>
        {t("Текущий пароль", "Азыркы сырсөз", "Current password")}
        <input
          type="password"
          autoComplete="current-password"
          required
          name="currentPassword"
          maxLength={128}
        />
      </label>
      <label>
        {t(
          "Новый пароль · от 8 символов",
          "Жаңы сырсөз · 8 белгиден",
          "New password · 8 characters minimum",
        )}
        <input
          type="password"
          autoComplete="new-password"
          required
          name="newPassword"
          minLength={8}
          maxLength={128}
        />
      </label>
      <label>
        {t("Повторите пароль", "Сырсөздү кайталаңыз", "Confirm password")}
        <input
          type="password"
          autoComplete="new-password"
          required
          name="confirm"
          maxLength={128}
        />
      </label>
      {message && <p role={done ? "status" : "alert"}>{message}</p>}
      <button disabled={busy} className="button button-primary">
        {busy ? "…" : t("Сохранить пароль", "Сактоо", "Save password")}
      </button>
    </form>
  );
}
