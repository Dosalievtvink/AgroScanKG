"use client";

import Image from "next/image";
import { Copy, Maximize, Minimize, QrCode, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Brand } from "@/components/brand";
import { choose } from "@/locales/messages";
import { useSettings } from "@/providers/settings";
import styles from "./qr-access.module.css";

const address = "agroscankg.vercel.app";
const url = `https://${address}/`;

export function QrAccess() {
  const language = useSettings((state) => state.language);
  const t = (ru: string, ky: string, en: string) =>
    choose(language, ru, ky, en);
  const dialog = useRef<HTMLDialogElement>(null);
  const nativeFullscreen = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState<"copied" | "failed" | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const openLabel = t(
    "Открыть на смартфоне",
    "Смартфондо ачуу",
    "Open on your phone",
  );

  useEffect(() => {
    function updateFullscreen() {
      if (dialog.current && document.fullscreenElement === dialog.current) {
        nativeFullscreen.current = true;
      } else if (nativeFullscreen.current) {
        nativeFullscreen.current = false;
        setExpanded(false);
      }
    }
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  function exitFullscreen() {
    if (dialog.current && document.fullscreenElement === dialog.current) {
      void document.exitFullscreen().catch(() => undefined);
    }
    setExpanded(false);
  }

  function toggleFullscreen() {
    if (expanded) {
      exitFullscreen();
    } else {
      setExpanded(true);
      if (!document.fullscreenElement)
        void dialog.current?.requestFullscreen?.().catch(() => undefined);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("copied");
    } catch {
      setNotice("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        className={`icon-button ${styles.launcher}`}
        title={openLabel}
        aria-label={openLabel}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <QrCode size={23} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        data-expanded={expanded || undefined}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onCancel={(event) => {
          if (expanded) {
            event.preventDefault();
            exitFullscreen();
          }
        }}
        onClose={() => {
          exitFullscreen();
          setNotice(null);
        }}
      >
        <div className={styles.content}>
          <header className={styles.header}>
            <Brand />
            <button
              type="button"
              className="icon-button"
              aria-label={t("Закрыть", "Жабуу", "Close")}
              onClick={() => dialog.current?.close()}
            >
              <X size={21} aria-hidden="true" />
            </button>
          </header>
          <h2 id={titleId}>
            {t(
              "AgroScanKG на вашем смартфоне",
              "AgroScanKG смартфонуңузда",
              "AgroScanKG on your phone",
            )}
          </h2>
          <p className={styles.description} id={descriptionId}>
            {t(
              "Отсканируйте QR-код и познакомьтесь с платформой",
              "QR-кодду сканерлеп, платформа менен таанышыңыз",
              "Scan the QR code to explore the platform",
            )}
          </p>
          <Image
            className={styles.code}
            src="/agroscan-qr.svg"
            width={480}
            height={480}
            alt={`QR · ${address}`}
            loading="eager"
            unoptimized
          />
          <a className={styles.address} href={url}>
            {address}
          </a>
          <div className={styles.actions}>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void copy()}
            >
              <Copy size={16} aria-hidden="true" />
              {t("Скопировать ссылку", "Шилтемени көчүрүү", "Copy link")}
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={toggleFullscreen}
            >
              {expanded ? (
                <Minimize size={16} aria-hidden="true" />
              ) : (
                <Maximize size={16} aria-hidden="true" />
              )}
              {expanded
                ? t(
                    "Выйти из полного экрана",
                    "Толук экрандан чыгуу",
                    "Exit full screen",
                  )
                : t("На весь экран", "Толук экран", "Full screen")}
            </button>
          </div>
          {notice && (
            <p className={styles.notice} role="status">
              {notice === "copied"
                ? t("Ссылка скопирована", "Шилтеме көчүрүлдү", "Link copied")
                : t(
                    "Выделите адрес выше, чтобы скопировать его вручную.",
                    "Даректи жогорудан белгилеп, кол менен көчүрүңүз.",
                    "Select the address above to copy it manually.",
                  )}
            </p>
          )}
        </div>
      </dialog>
    </>
  );
}
