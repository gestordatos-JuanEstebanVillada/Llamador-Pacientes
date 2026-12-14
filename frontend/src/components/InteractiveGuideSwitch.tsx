import { driver, type DriveStep } from "driver.js";
import { HelpCircle, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export type GuideStepItem = {
  id: string;
  title: string;
  subtitle?: string;
  element: string;
  popover: {
    title: string;
    description: string;
    side?: "top" | "right" | "bottom" | "left";
    align?: "start" | "center" | "end";
  };
  /** Evita clics reales en el elemento durante la guía (p. ej. facturación). */
  disableActiveInteraction?: boolean;
  onHighlightStarted?: () => void;
  onHighlighted?: () => void;
  onDeselected?: () => void;
  waitForElement?: number;
};

export type GuideMenuItem = {
  id: string;
  title: string;
  subtitle?: string;
  startStepIndex: number;
};

interface InteractiveGuideSwitchProps {
  steps: GuideStepItem[];
  /** Si se define, el menú lista estos temas en lugar de un ítem por paso. */
  menuItems?: GuideMenuItem[];
  onTourStart?: (startIndex: number) => void;
  onTourEnd?: () => void;
  onStepChange?: (stepIndex: number, step: GuideStepItem) => void;
}

export function InteractiveGuideSwitch({
  steps,
  menuItems,
  onTourStart,
  onTourEnd,
  onStepChange,
}: InteractiveGuideSwitchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const driverRef = useRef<ReturnType<typeof driver> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

  const finishTour = useCallback(() => {
    driverRef.current = null;
    setIsOpen(false);
    setMenuOpen(false);
    onTourEnd?.();
  }, [onTourEnd]);

  const startTour = useCallback(
    (startIndex: number) => {
      if (steps.length === 0) return;
      driverRef.current?.destroy();

      const driveSteps: DriveStep[] = steps.map((s) => ({
        element: s.element,
        disableActiveInteraction: s.disableActiveInteraction ?? false,
        waitForElement: s.waitForElement,
        popover: {
          title: s.popover.title,
          description: s.popover.description,
          side: s.popover.side ?? "bottom",
          align: s.popover.align ?? "start",
        },
        onHighlightStarted: () => {
          s.onHighlightStarted?.();
        },
        onHighlighted: () => {
          s.onHighlighted?.();
          const idx = driverRef.current?.getActiveIndex();
          if (idx != null && stepsRef.current[idx]) {
            onStepChange?.(idx, stepsRef.current[idx]);
          }
        },
        onDeselected: () => {
          s.onDeselected?.();
        },
      }));

      const driverObj = driver({
        steps: driveSteps,
        showProgress: true,
        allowClose: true,
        overlayOpacity: 0.45,
        stagePadding: 8,
        smoothScroll: true,
        popoverClass: "liga-driver-popover",
        nextBtnText: "Siguiente →",
        prevBtnText: "← Anterior",
        doneBtnText: "Finalizar",
        onDestroyed: () => {
          finishTour();
        },
      });

      driverRef.current = driverObj;
      setMenuOpen(false);
      onTourStart?.(startIndex);
      driverObj.drive(startIndex);
    },
    [steps, onTourStart, onStepChange, finishTour],
  );

  const handleToggle = () => {
    if (isOpen) {
      driverRef.current?.destroy();
      return;
    }
    setIsOpen(true);
    setMenuOpen(true);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      setIsOpen(false);
      setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [menuOpen]);

  useEffect(() => () => driverRef.current?.destroy(), []);

  const menuEntries =
    menuItems ??
    steps.map((s, index) => ({
      id: s.id,
      title: s.title,
      subtitle: s.subtitle,
      startStepIndex: index,
    }));

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        role="switch"
        aria-checked={isOpen}
        aria-label="Guía interactiva"
        onClick={handleToggle}
        className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
          isOpen
            ? "border-rose-200 bg-rose-50 text-rose-700"
            : "border-slate-200 bg-slate-100 text-slate-600"
        }`}
      >
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            isOpen ? "bg-rose-200" : "bg-slate-200"
          }`}
          aria-hidden
        >
          <span
            className={`inline-block h-4 w-4 rounded-full shadow-sm transition-transform ${
              isOpen ? "translate-x-[18px] bg-rose-600" : "translate-x-0.5 bg-slate-400"
            }`}
          />
        </span>
        {isOpen ? (
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
        ) : (
          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        )}
        Guía interactiva
      </button>

      {menuOpen && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
          <p className="px-1 text-sm font-semibold text-slate-800">¿Qué necesitas aprender a hacer?</p>
          <button
            type="button"
            onClick={() => startTour(0)}
            className="mt-2 w-full rounded-xl bg-[#E11D48] px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            Iniciar recorrido completo
          </button>
          <ol className="mt-3 max-h-[min(60vh,320px)] space-y-0.5 overflow-y-auto">
            {menuEntries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => startTour(entry.startStepIndex)}
                  className="w-full rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-rose-50/70"
                >
                  <p className="text-sm font-medium text-slate-800">{entry.title}</p>
                  {entry.subtitle ? (
                    <p className="mt-0.5 text-xs text-slate-500">{entry.subtitle}</p>
                  ) : null}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}