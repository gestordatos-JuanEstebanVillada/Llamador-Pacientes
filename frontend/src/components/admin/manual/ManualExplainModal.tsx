import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";

import type { FlowNodeId } from "./ManualFlowMap";
import {
  ADMIN_DIGITURNO_FEATURES,
  ADMIN_LLAMADOR_FEATURES,
  FACTURACION_FEATURES,
  MEDICO_FEATURES,
  MODAL_INTROS,
  PANTALLA_FEATURES,
  RECEPCION_FEATURES,
  type AdminTab,
  type ModalFeature,
} from "./manualModalContent";

type Props = {
  nodeId: FlowNodeId | null;
  onClose: () => void;
};

function FeatureList({ items }: { items: ModalFeature[] }) {
  return (
    <ul className="mt-4 max-h-[min(52vh,420px)] space-y-2 overflow-y-auto pr-1">
      {items.map((f) => (
        <li
          key={f.title}
          className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5"
        >
          <span className="text-lg leading-none" aria-hidden>
            {f.icon}
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">{f.title}</p>
            <p className="text-xs leading-relaxed text-slate-600">{f.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function AdminModalBody() {
  const [tab, setTab] = useState<AdminTab>("llamador");
  const intro = MODAL_INTROS.admin;
  return (
    <>
      <p className="mt-2 text-sm text-slate-600">{intro.summary}</p>
      <div className="relative mt-4 flex rounded-xl bg-slate-100 p-1">
        {(["llamador", "digiturno"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`relative flex-1 rounded-lg py-2 text-sm font-semibold ${
              tab === t ? "text-rose-700" : "text-slate-600"
            }`}
          >
            {tab === t && (
              <motion.span
                layoutId="manual-modal-admin-tab"
                className="absolute inset-0 rounded-lg bg-white shadow-sm"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            <span className="relative">{t === "llamador" ? "Llamador" : "Digiturno"}</span>
          </button>
        ))}
      </div>
      <FeatureList items={tab === "llamador" ? ADMIN_LLAMADOR_FEATURES : ADMIN_DIGITURNO_FEATURES} />
    </>
  );
}

function bodyFor(nodeId: FlowNodeId) {
  const intro = MODAL_INTROS[nodeId];
  switch (nodeId) {
    case "admin":
      return <AdminModalBody />;
    case "recepcion":
      return (
        <>
          <p className="mt-2 text-sm text-slate-600">{intro.summary}</p>
          <FeatureList items={RECEPCION_FEATURES} />
        </>
      );
    case "facturacion":
      return (
        <>
          <p className="mt-2 text-sm text-slate-600">{intro.summary}</p>
          <FeatureList items={FACTURACION_FEATURES} />
        </>
      );
    case "medico":
      return (
        <>
          <p className="mt-2 text-sm text-slate-600">{intro.summary}</p>
          <FeatureList items={MEDICO_FEATURES} />
        </>
      );
    case "pantalla":
      return (
        <>
          <p className="mt-2 text-sm text-slate-600">{intro.summary}</p>
          <FeatureList items={PANTALLA_FEATURES} />
        </>
      );
    default:
      return null;
  }
}

export function ManualExplainModal({ nodeId, onClose }: Props) {
  useEffect(() => {
    if (!nodeId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [nodeId, onClose]);

  if (typeof document === "undefined") return null;

  const title = nodeId ? MODAL_INTROS[nodeId].title : "";

  return createPortal(
    <AnimatePresence>
      {nodeId && (
        <motion.div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-modal-title"
        >
          <button
            type="button"
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            aria-label="Cerrar"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <Card title={title} onClose={onClose}>
              {nodeId && bodyFor(nodeId)}
            </Card>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function Card({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <motion.div layout className="flex items-start justify-between gap-3 shrink-0">
        <h2 id="manual-modal-title" className="text-xl font-bold text-slate-900">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          aria-label="Cerrar modal"
        >
          <X className="h-5 w-5" />
        </button>
      </motion.div>
      <div className="mt-1 min-h-0 flex-1 overflow-hidden">{children}</div>
    </>
  );
}