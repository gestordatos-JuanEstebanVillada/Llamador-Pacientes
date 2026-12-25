import { useEffect } from "react";

/** Título estático de pestaña (restaura al desmontar el título del index). */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    const prev = document.title;
    document.title = title;
    return () => {
      document.title = prev;
    };
  }, [title]);
}