"use client";
import { startTransition } from "react";
import { useSettings } from "@/providers/settings";
import { choose } from "@/locales/messages";
export default function PageError({ retry }: { retry: () => void }) {
  const language = useSettings((s) => s.language);
  return (
    <main className="workspace-content">
      <section className="panel region-panel" role="alert">
        <h1>
          {choose(
            language,
            "Не удалось открыть страницу",
            "Барак ачылган жок",
            "Unable to open page",
          )}
        </h1>
        <p>
          {choose(
            language,
            "Проверьте соединение. Если вы отправили заявку, проверьте её статус перед повторной отправкой.",
            "Байланышты текшериңиз. Арызды кайра жөнөтүүдөн мурда абалын текшериңиз.",
            "Check your connection. Check your request status before submitting again.",
          )}
        </p>
        <button
          className="button button-primary"
          onClick={() => startTransition(retry)}
        >
          {choose(language, "Повторить", "Кайталоо", "Retry")}
        </button>
      </section>
    </main>
  );
}
