import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { colaFaviconBadgeText } from "../lib/colaTabNotificationBadge";

const FAVICON_ORIGINAL_HREF = "/img/logo.svg?v=2";
const TITLE_BLINK_MS = 1_500;

export type ColaNotifItem = { id: number; codigo_ficha?: string | null };

type DesktopPermission = NotificationPermission | "unsupported" | "default";

function getFaviconLink(): HTMLLinkElement | null {
  return document.querySelector('link[rel="icon"]');
}

let logoImagePromise: Promise<HTMLImageElement | null> | null = null;

function loadLogoImage(): Promise<HTMLImageElement | null> {
  if (!logoImagePromise) {
    logoImagePromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = FAVICON_ORIGINAL_HREF;
    });
  }
  return logoImagePromise;
}

async function renderFaviconBadge(badge: string): Promise<string | null> {
  if (!badge) return FAVICON_ORIGINAL_HREF;
  const logo = await loadLogoImage();
  if (!logo) return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(logo, 0, 0, 64, 64);
    const r = 18;
    const cx = 64 - r + 2;
    const cy = r - 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#DC2626";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badge, cx, cy + 0.5);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

function isBackgroundTab(): boolean {
  return document.hidden || !document.hasFocus();
}

export function useTabQueueNotifications(options: {
  enabled: boolean;
  moduleLabel: string;
  colaCount: number;
  colaItems: ColaNotifItem[];
}): {
  desktopPermission: DesktopPermission;
  requestDesktopPermission: () => Promise<void>;
} {
  const { enabled, moduleLabel, colaCount, colaItems } = options;
  const baseTitle = `${moduleLabel} · Digiturno`;

  const [desktopPermission, setDesktopPermission] = useState<DesktopPermission>(() => {
    if (typeof Notification === "undefined") return "unsupported";
    return Notification.permission;
  });

  const primedRef = useRef(false);
  const prevIdsRef = useRef<Set<number>>(new Set());
  const prevCountRef = useRef(0);
  const lastBadgeRef = useRef("");
  const titleBlinkTimerRef = useRef<number | null>(null);
  const titleBlinkAltRef = useRef(false);
  const desktopNotifRef = useRef<Notification | null>(null);
  const colaItemsKey = useMemo(
    () =>
      colaItems
        .map((i) => i.id)
        .slice()
        .sort((a, b) => a - b)
        .join(","),
    [colaItems],
  );

  const setFaviconHref = useCallback((href: string) => {
    const link = getFaviconLink();
    if (link) link.href = href;
  }, []);

  const applyFavicon = useCallback(
    async (count: number) => {
      const badge = colaFaviconBadgeText(count);
      if (badge === lastBadgeRef.current) return;
      lastBadgeRef.current = badge;
      if (!badge) {
        setFaviconHref(FAVICON_ORIGINAL_HREF);
        return;
      }
      const dataUrl = await renderFaviconBadge(badge);
      if (dataUrl) setFaviconHref(dataUrl);
    },
    [setFaviconHref],
  );

  const stopTitleBlink = useCallback(() => {
    if (titleBlinkTimerRef.current != null) {
      window.clearInterval(titleBlinkTimerRef.current);
      titleBlinkTimerRef.current = null;
    }
    titleBlinkAltRef.current = false;
  }, []);

  const applyStaticTitle = useCallback(
    (count: number) => {
      if (count > 0) document.title = `(${count}) ${baseTitle}`;
      else document.title = baseTitle;
    },
    [baseTitle],
  );

  const startTitleBlinkIfNeeded = useCallback(
    (count: number) => {
      stopTitleBlink();
      if (count <= 0 || !document.hidden) {
        applyStaticTitle(count);
        return;
      }
      const tick = () => {
        titleBlinkAltRef.current = !titleBlinkAltRef.current;
        document.title = titleBlinkAltRef.current
          ? `(${count}) ¡Nueva ficha! · Digiturno`
          : `(${count}) ${baseTitle}`;
      };
      tick();
      titleBlinkTimerRef.current = window.setInterval(tick, TITLE_BLINK_MS);
    },
    [applyStaticTitle, baseTitle, stopTitleBlink],
  );

  const closeDesktopNotification = useCallback(() => {
    try {
      desktopNotifRef.current?.close();
    } catch {
      /* ignore */
    }
    desktopNotifRef.current = null;
  }, []);

  const showDesktopNotification = useCallback(
    (count: number, codigoFicha: string | null | undefined) => {
      if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
      if (!isBackgroundTab()) return;
      const body = codigoFicha?.trim()
        ? `Ficha ${codigoFicha.trim()} esperando atención`
        : `Hay ${count} ficha(s) esperando atención`;
      try {
        closeDesktopNotification();
        const n = new Notification(`Nueva ficha en cola (${count})`, {
          body,
          icon: FAVICON_ORIGINAL_HREF,
          tag: "digiturno-cola",
          silent: true,
          ...({ renotify: true } as NotificationOptions),
        });
        n.onclick = () => {
          window.focus();
          n.close();
        };
        desktopNotifRef.current = n;
      } catch {
        /* ignore */
      }
    },
    [closeDesktopNotification],
  );

  const requestDesktopPermission = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    try {
      const result = await Notification.requestPermission();
      setDesktopPermission(result);
    } catch {
      setDesktopPermission(Notification.permission);
    }
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (!enabled) return;
      if (document.visibilityState === "visible") {
        stopTitleBlink();
        applyStaticTitle(colaCount);
      } else if (colaCount > 0) {
        startTitleBlinkIfNeeded(colaCount);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [enabled, colaCount, applyStaticTitle, startTitleBlinkIfNeeded, stopTitleBlink]);

  useEffect(() => {
    if (!enabled) {
      primedRef.current = false;
      prevIdsRef.current = new Set();
      prevCountRef.current = 0;
      lastBadgeRef.current = "";
      stopTitleBlink();
      closeDesktopNotification();
      setFaviconHref(FAVICON_ORIGINAL_HREF);
      document.title = baseTitle;
      return () => {
        stopTitleBlink();
        closeDesktopNotification();
        setFaviconHref(FAVICON_ORIGINAL_HREF);
      };
    }

    const currentIds = new Set(
      colaItemsKey ? colaItemsKey.split(",").map((x) => Number(x)) : [],
    );

    if (!primedRef.current) {
      primedRef.current = true;
      prevIdsRef.current = currentIds;
      prevCountRef.current = colaCount;
      void applyFavicon(colaCount);
      if (document.hidden && colaCount > 0) startTitleBlinkIfNeeded(colaCount);
      else applyStaticTitle(colaCount);
      if (colaCount === 0) closeDesktopNotification();
      return;
    }

    const newItems = colaItems.filter((item) => !prevIdsRef.current.has(item.id));
    const countGrew = colaCount > prevCountRef.current;
    prevIdsRef.current = currentIds;
    prevCountRef.current = colaCount;

    void applyFavicon(colaCount);
    if (document.hidden && colaCount > 0) startTitleBlinkIfNeeded(colaCount);
    else {
      stopTitleBlink();
      applyStaticTitle(colaCount);
    }

    if (colaCount === 0) {
      closeDesktopNotification();
      return;
    }

    const gotNewFicha = newItems.length > 0 || countGrew;
    if (gotNewFicha && isBackgroundTab()) {
      const codigo =
        newItems.length > 0
          ? newItems[newItems.length - 1]!.codigo_ficha
          : colaItems[colaItems.length - 1]?.codigo_ficha;
      showDesktopNotification(colaCount, codigo);
    }
  }, [
    enabled,
    colaCount,
    colaItems,
    colaItemsKey,
    baseTitle,
    applyFavicon,
    applyStaticTitle,
    startTitleBlinkIfNeeded,
    stopTitleBlink,
    closeDesktopNotification,
    setFaviconHref,
    showDesktopNotification,
  ]);

  return {
    desktopPermission,
    requestDesktopPermission,
  };
}