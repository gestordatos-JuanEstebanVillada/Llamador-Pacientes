import { useCallback, useEffect, useRef, useState } from "react";

import institutionalVideoUrl from "../../../video/Videos pantallas unificado - Julio.mp4";
import { BrandLogo } from "../BrandLogo";
import { youtubeEmbedUrl } from "../../lib/youtube";
import type { PantallaVideoConfig } from "../../types";

const institutionalVideoBlobCache: {
  objectUrl: string | null;
  inflight: Promise<string> | null;
} = {
  objectUrl: null,
  inflight: null,
};

function releaseInstitutionalVideoBlob(): void {
  if (institutionalVideoBlobCache.objectUrl) {
    URL.revokeObjectURL(institutionalVideoBlobCache.objectUrl);
    institutionalVideoBlobCache.objectUrl = null;
  }
}

async function resolveBundledPlaybackSrc(fallbackSrc: string): Promise<string> {
  if (institutionalVideoBlobCache.objectUrl) {
    return institutionalVideoBlobCache.objectUrl;
  }
  if (!institutionalVideoBlobCache.inflight) {
    institutionalVideoBlobCache.inflight = (async () => {
      try {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          return fallbackSrc;
        }
        const response = await fetch(fallbackSrc);
        if (!response.ok) throw new Error("video fetch failed");
        const blob = await response.blob();
        releaseInstitutionalVideoBlob();
        const objectUrl = URL.createObjectURL(blob);
        institutionalVideoBlobCache.objectUrl = objectUrl;
        return objectUrl;
      } catch {
        return fallbackSrc;
      } finally {
        institutionalVideoBlobCache.inflight = null;
      }
    })();
  }
  return institutionalVideoBlobCache.inflight;
}

export function PantallaInstitutionalPlayer({
  config,
  suspended = false,
  showLogo = true,
  fillParent = false,
}: {
  config: PantallaVideoConfig;
  suspended?: boolean;
  showLogo?: boolean;
  /** Rellena un contenedor padre `aspect-video` (pantalla TV) sin segunda caja 16:9. */
  fillParent?: boolean;
}) {
  const shellClass = fillParent
    ? "relative h-full w-full overflow-hidden"
    : "relative aspect-video w-full overflow-hidden bg-black";
  const videoRef = useRef<HTMLVideoElement>(null);
  const needsReloadRef = useRef(false);
  const reloadTimerRef = useRef<number | undefined>(undefined);
  const objectUrlRef = useRef<string | null>(null);
  const [bundledFallback, setBundledFallback] = useState(false);
  const [playbackSrc, setPlaybackSrc] = useState(institutionalVideoUrl);

  const useYoutube = !bundledFallback && config.tipo === "youtube" && Boolean(config.youtube_id);
  const youtubeId = useYoutube ? config.youtube_id : null;

  useEffect(() => {
    setBundledFallback(false);
  }, [config.tipo, config.youtube_id, config.actualizado_en]);

  const recoverVideoPlayback = useCallback(async () => {
    const video = videoRef.current;
    if (!video || useYoutube) return;

    const src = await resolveBundledPlaybackSrc(institutionalVideoUrl);
    objectUrlRef.current = src !== institutionalVideoUrl ? src : objectUrlRef.current ?? null;
    setPlaybackSrc(src);

    const shouldRecover =
      needsReloadRef.current ||
      video.error != null ||
      video.paused ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA;

    if (!shouldRecover && !video.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      needsReloadRef.current = false;
      return;
    }

    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    const currentSrc = video.currentSrc || video.getAttribute("src") || "";
    if (currentSrc !== src) {
      video.src = src;
    }

    try {
      video.load();
      await video.play();
      needsReloadRef.current = false;
    } catch {
      /* autoplay bloqueado */
    }
  }, [useYoutube]);

  const scheduleReloadIfOnline = useCallback(() => {
    if (useYoutube) return;
    needsReloadRef.current = true;
    if (!navigator.onLine) return;
    if (reloadTimerRef.current !== undefined) {
      window.clearTimeout(reloadTimerRef.current);
    }
    reloadTimerRef.current = window.setTimeout(() => {
      reloadTimerRef.current = undefined;
      void recoverVideoPlayback();
    }, 1000);
  }, [recoverVideoPlayback, useYoutube]);

  const handleFallbackToDefaultVideo = useCallback(() => {
    if (!useYoutube) {
      scheduleReloadIfOnline();
      return;
    }
    setBundledFallback(true);
  }, [scheduleReloadIfOnline, useYoutube]);

  useEffect(() => {
    if (useYoutube) return undefined;

    let mounted = true;

    void resolveBundledPlaybackSrc(institutionalVideoUrl).then((src) => {
      if (!mounted) return;
      objectUrlRef.current = src !== institutionalVideoUrl ? src : null;
      setPlaybackSrc(src);
      void recoverVideoPlayback();
    });

    const onOnline = () => {
      void recoverVideoPlayback();
    };

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const video = videoRef.current;
      if (video?.paused) {
        void recoverVideoPlayback();
      }
    };

    const onPageHide = () => {
      releaseInstitutionalVideoBlob();
      objectUrlRef.current = null;
    };

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      mounted = false;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      if (reloadTimerRef.current !== undefined) {
        window.clearTimeout(reloadTimerRef.current);
      }
    };
  }, [recoverVideoPlayback, useYoutube]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || useYoutube) return;
    if (video.paused) {
      void video.play().catch(() => {});
    }
  }, [playbackSrc, useYoutube]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || useYoutube) return;
    if (suspended) {
      video.pause();
      return;
    }
    void video.play().catch(() => {});
  }, [suspended, useYoutube]);

  if (youtubeId) {
    const embed = youtubeEmbedUrl(youtubeId);
    return (
      <div className={shellClass}>
        <iframe
          key={youtubeId}
          src={embed}
          title="Video institucional"
          className="pointer-events-none block h-full w-full border-0"
          allow="autoplay; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  const videoKey = `default:${config.actualizado_en}:${playbackSrc}`;

  return (
    <div className={shellClass}>
      {showLogo ? (
        <div
          className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center"
          aria-hidden
        >
          <BrandLogo className="h-16 w-auto opacity-40 sm:h-20 lg:h-24 2xl:h-28" />
        </div>
      ) : null}
      <video
        key={videoKey}
        ref={videoRef}
        src={playbackSrc}
        autoPlay
        loop
        muted
        playsInline
        onError={handleFallbackToDefaultVideo}
        onStalled={scheduleReloadIfOnline}
        onEmptied={scheduleReloadIfOnline}
        className="relative z-10 block h-full w-full object-cover"
        aria-label="Video institucional Fundación La Liga"
      />
    </div>
  );
}