import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Compass, Pause, Play, RefreshCw, Sparkles } from "lucide-react";

import { useDocumentTitle } from "../../../hooks/useDocumentTitle";
import { ManualExplainModal } from "./ManualExplainModal";
import { FlowMapLegend, ManualFlowMap, type FlowNodeId } from "./ManualFlowMap";
import { ManualStickStage } from "./ManualStickStage";
import {
  SCENE_COUNT,
  SCENE_GRAPH,
  SCENE_TITLES,
  sceneAnimationScale,
  sceneDurationMs,
} from "./manualSimulation";

export function ManualDeUsoView() {
  useDocumentTitle("Mapa de flujo · Llamador y Digiturno");

  const [modalNode, setModalNode] = useState<FlowNodeId | null>(null);
  const [simRunning, setSimRunning] = useState(false);
  const [simPaused, setSimPaused] = useState(false);
  const [scene, setScene] = useState(0);
  const [showComplete, setShowComplete] = useState(false);
  const [timerSec, setTimerSec] = useState(0);
  const [timerMode, setTimerMode] = useState<"cm" | "au" | null>(null);
  const [slowPace, setSlowPace] = useState(false);
  const [sceneProgress, setSceneProgress] = useState(0);
  const [wasRunningBeforeModal, setWasRunningBeforeModal] = useState(false);

  const timeoutRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const progressRafRef = useRef<number | null>(null);
  const simRunningRef = useRef(simRunning);
  const simPausedRef = useRef(simPaused);
  const slowPaceRef = useRef(slowPace);
  simRunningRef.current = simRunning;
  simPausedRef.current = simPaused;
  slowPaceRef.current = slowPace;

  const graph = SCENE_GRAPH[scene] ?? SCENE_GRAPH[0]!;

  const mapSimProps = useMemo(
    () => ({
      simPulseNodes: simRunning && !showComplete ? graph.pulseNodes : [],
      simActiveEdgeId: simRunning && !showComplete ? graph.activeEdgeId : null,
      colaBadge: simRunning && !showComplete ? graph.colaBadge : 0,
    }),
    [simRunning, showComplete, graph.pulseNodes, graph.activeEdgeId, graph.colaBadge],
  );

  const clearTimers = useCallback(() => {
    if (timeoutRef.current != null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (progressRafRef.current != null) {
      cancelAnimationFrame(progressRafRef.current);
      progressRafRef.current = null;
    }
  }, []);

  const resetSim = useCallback(() => {
    clearTimers();
    setSimRunning(false);
    setSimPaused(false);
    setScene(0);
    setShowComplete(false);
    setTimerSec(0);
    setTimerMode(null);
    setSceneProgress(0);
  }, [clearTimers]);

  const runSceneTimer = useCallback(
    (fromScene: number) => {
      clearTimers();
      if (!simRunningRef.current || simPausedRef.current) return;
      if (fromScene >= SCENE_COUNT) {
        setShowComplete(true);
        setSimRunning(false);
        return;
      }
      const duration = sceneDurationMs(fromScene, slowPaceRef.current);
      const started = performance.now();
      let lastUiProgress = -1;
      const tickProgress = () => {
        if (!simRunningRef.current || simPausedRef.current) return;
        const p = Math.min(1, (performance.now() - started) / duration);
        if (p >= 1 || p - lastUiProgress >= 0.02) {
          lastUiProgress = p;
          setSceneProgress(p);
        }
        if (p < 1) progressRafRef.current = requestAnimationFrame(tickProgress);
      };
      progressRafRef.current = requestAnimationFrame(tickProgress);

      timeoutRef.current = window.setTimeout(() => {
        if (!simRunningRef.current || simPausedRef.current) return;
        const next = fromScene + 1;
        if (next >= SCENE_COUNT) {
          setShowComplete(true);
          setSimRunning(false);
          setSceneProgress(1);
        } else {
          setScene(next);
          setSceneProgress(0);
          runSceneTimer(next);
        }
      }, duration);
    },
    [clearTimers],
  );

  const setPace = useCallback(
    (slow: boolean) => {
      slowPaceRef.current = slow;
      setSlowPace(slow);
      if (simRunningRef.current && !simPausedRef.current) {
        clearTimers();
        setSceneProgress(0);
        window.setTimeout(() => runSceneTimer(scene), 0);
      }
    },
    [clearTimers, runSceneTimer, scene],
  );

  useEffect(() => {
    if ((scene !== 4 && scene !== 9) || !simRunning || simPaused) {
      if (scene !== 4 && scene !== 9) {
        setTimerMode(null);
        if (timerRef.current != null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
      }
      return;
    }
    const max = scene === 4 ? 5 : 4;
    setTimerMode(scene === 4 ? "cm" : "au");
    setTimerSec(0);
    const duration = sceneDurationMs(scene, slowPaceRef.current);
    const stepMs = (duration * 0.58) / max;
    timerRef.current = window.setInterval(() => {
      setTimerSec((t) => Math.min(t + 1, max));
    }, stepMs);
    return () => {
      if (timerRef.current != null) window.clearInterval(timerRef.current);
    };
  }, [scene, simRunning, simPaused, slowPace]);

  const startSim = useCallback(() => {
    clearTimers();
    setSimPaused(false);
    setShowComplete(false);
    setScene(0);
    setTimerSec(0);
    setTimerMode(null);
    setSceneProgress(0);
    setSimRunning(true);
    window.setTimeout(() => runSceneTimer(0), 0);
  }, [clearTimers, runSceneTimer]);

  const togglePause = useCallback(() => {
    if (!simRunning) return;
    if (simPaused) {
      setSimPaused(false);
      window.setTimeout(() => runSceneTimer(scene), 0);
    } else {
      clearTimers();
      setSimPaused(true);
    }
  }, [simRunning, simPaused, scene, clearTimers, runSceneTimer]);

  const onNodeClick = useCallback(
    (id: FlowNodeId) => {
      if (simRunningRef.current && !simPausedRef.current) {
        setWasRunningBeforeModal(true);
        clearTimers();
        setSimPaused(true);
      }
      setModalNode(id);
    },
    [clearTimers],
  );

  const closeModal = useCallback(() => {
    setModalNode(null);
    if (wasRunningBeforeModal) {
      setWasRunningBeforeModal(false);
      setSimPaused(false);
      window.setTimeout(() => runSceneTimer(scene), 0);
    }
  }, [wasRunningBeforeModal, runSceneTimer, scene, clearTimers]);

  const jumpScene = useCallback(
    (ix: number) => {
      clearTimers();
      setShowComplete(false);
      setScene(ix);
      setSceneProgress(0);
      setTimerSec(ix === 4 ? 2 : ix === 9 ? 2 : 0);
      setTimerMode(ix === 4 ? "cm" : ix === 9 ? "au" : null);
      setSimRunning(true);
      setSimPaused(false);
      window.setTimeout(() => runSceneTimer(ix), 0);
    },
    [clearTimers, runSceneTimer],
  );

  const simControls = useMemo(
    () => (
      <div className="space-y-2 border-b border-slate-700/50 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {!simRunning || showComplete ? (
            <button
              type="button"
              onClick={startSim}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-rose-700"
            >
              <Sparkles className="h-4 w-4" />
              Iniciar simulación
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100"
              >
                {simPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {simPaused ? "Reanudar" : "Pausar"}
              </button>
              <button
                type="button"
                onClick={resetSim}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 px-3 py-2 text-xs font-medium text-slate-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reiniciar
              </button>
            </>
          )}
          <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-400">
            <span>Ritmo:</span>
            <button
              type="button"
              onClick={() => setPace(false)}
              className={`rounded px-2 py-0.5 ${!slowPace ? "bg-slate-700 text-white" : "hover:text-slate-200"}`}
            >
              Normal
            </button>
            <button
              type="button"
              onClick={() => setPace(true)}
              className={`rounded px-2 py-0.5 ${slowPace ? "bg-slate-700 text-white" : "hover:text-slate-200"}`}
              title="Aprox. el doble de tiempo por escena"
            >
              Lento
            </button>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {SCENE_TITLES.map((_, ix) => (
            <button
              key={SCENE_TITLES[ix]}
              type="button"
              title={SCENE_TITLES[ix]}
              onClick={() => jumpScene(ix)}
              className={`flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold ${
                scene === ix && simRunning && !showComplete
                  ? "bg-rose-600 text-white"
                  : "bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200"
              }`}
            >
              {ix + 1}
            </button>
          ))}
        </div>
        {simRunning && !showComplete && (
          <div className="h-1 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-rose-500 to-rose-400 transition-[width] duration-75 ease-linear"
              style={{ width: `${Math.round(sceneProgress * 100)}%` }}
            />
          </div>
        )}
      </div>
    ),
    [
      simRunning,
      showComplete,
      simPaused,
      scene,
      sceneProgress,
      slowPace,
      setPace,
      resetSim,
      togglePause,
      startSim,
      jumpScene,
    ],
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-6">
      <header className="relative overflow-hidden rounded-3xl border border-slate-200/60 bg-white px-6 py-7 shadow-sm md:px-8">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_15%,rgba(225,29,72,0.07),transparent_55%)]"
          aria-hidden
        />
        <div className="relative max-w-2xl">
          <span className="inline-flex rounded-full border border-rose-100 bg-rose-50/90 px-3 py-1 text-[11px] font-semibold text-rose-700">
            Demostración interactiva · Sin conexión a BD
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            Cómo funciona Llamador y Digiturno
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Mapa ilustrativo solo en el navegador: no guarda datos, no consulta pacientes reales ni
            el servidor. Pulse un nodo para leer qué hace, o <strong>Iniciar simulación</strong> para
            ver el recorrido animado (ficticio).
          </p>
        </div>
      </header>

      <section className="overflow-hidden rounded-3xl border border-slate-700/80 bg-gradient-to-b from-slate-800 to-slate-900 shadow-xl">
        <div className="flex items-center gap-2 border-b border-slate-700/50 px-4 py-3">
          <Compass className="h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <h2 className="text-base font-bold text-white">Mapa del flujo</h2>
            <p className="text-[11px] text-slate-400">
              Animación de ejemplo (no es la app operativa): cédula{" "}
              <strong className="text-slate-300">123456</strong>, fichas{" "}
              <strong className="text-slate-300">CM1</strong> /{" "}
              <strong className="text-slate-300">AU1</strong>. Use <strong>Lento</strong> si necesita
              más tiempo para leer cada paso.
            </p>
          </div>
        </div>

        {simControls}

        <div className="px-2 pt-1">
          <ManualFlowMap {...mapSimProps} onNodeClick={onNodeClick} />
        </div>

        <FlowMapLegend />

        <ManualStickStage
          scene={scene}
          showComplete={showComplete}
          timerSec={timerSec}
          timerMode={timerMode}
          animScale={sceneAnimationScale(slowPace)}
          onRepeat={startSim}
        />
      </section>

      <ManualExplainModal nodeId={modalNode} onClose={closeModal} />
    </div>
  );
}