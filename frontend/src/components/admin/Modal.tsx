import { useEffect, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { createPortal } from "react-dom";

export type ModalSize = "default" | "gestor";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  saving?: boolean;
  submitLabel?: string;
  savingLabel?: string;
  children: ReactNode;
  /** `gestor`: modal ancho con scroll interno para permisos por columnas. */
  size?: ModalSize;
}

export function Modal({
  open,
  title,
  onClose,
  onSubmit,
  saving,
  submitLabel = "Guardar",
  savingLabel,
  children,
  size = "default",
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const busyLabel = savingLabel ?? (submitLabel === "Crear" ? "Creando..." : "Guardando...");

  const cardClass =
    size === "gestor"
      ? "w-full max-w-[96vw] sm:max-w-xl md:max-w-3xl lg:max-w-5xl xl:max-w-6xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      : "w-full max-w-md sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 lg:p-6 m-0"
      onClick={onClose}
      role="presentation"
    >
      <div
        className={cardClass}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-gray-100 px-4 py-3.5 sm:px-6">
            <h3 id="modal-title" className="text-lg font-semibold text-slate-800">
              {title}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-50 hover:text-slate-600"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">{children}</div>

          <div className="flex shrink-0 items-center justify-end gap-3 border-t border-gray-100 bg-gray-50/80 px-4 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {saving ? busyLabel : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}