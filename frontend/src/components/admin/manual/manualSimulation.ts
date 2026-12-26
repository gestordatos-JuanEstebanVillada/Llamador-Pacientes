import type { FlowNodeId } from "./ManualFlowMap";

/** Letras parametrizables en Admin; en el simulacro usamos AU como ejemplo de Autorización. */
export const DEMO_CEDULA = "123456";
export const FICHA_CM = "CM1";
export const FICHA_AU = "AU1";

export const SCENE_TITLES = [
  "Recepción",
  "Ficha CM1",
  "Cola CM",
  "TV · CM",
  "Atención CM",
  "Médico · TV",
  "Vuelve",
  "Ficha AU1",
  "TV · AU",
  "Autorización",
] as const;

export const SCENE_SUBTITLES = [
  "El paciente llega a Recepción para anunciar su cita médica.",
  "Se consulta la cédula 123456 (solo lectura) y se emite la ficha CM1. CM significa Citas Médicas.",
  "La ficha CM1 pasa a la cola de Facturación. La Ventanilla 1 está asignada a CM (Citas Médicas).",
  "Ventanilla 1 (CM · Citas Médicas) llama la ficha CM1 y el anuncio aparece en la Pantalla TV.",
  "Mientras se atiende en Ventanilla 1 (CM), el sistema mide el tiempo de atención de Facturación.",
  "Luego el médico llama desde su consultorio hacia la misma Pantalla TV (voz TTS).",
  "Al salir de consulta, si necesita una autorización, inicia otro proceso: el paciente vuelve a Recepción.",
  "Recepción emite una nueva ficha solo para Autorización (AU1). Es un turno nuevo, separado del de CM.",
  "Autorizaciones llama la nueva ficha AU1 hacia la misma Pantalla TV.",
  "Autorizaciones mide su propio tiempo de atención independiente al de Facturación (CM).",
] as const;

/** Duración por escena (ms) — ritmo Normal (pausado, legible). */
export const SCENE_MS_NORMAL = [
  6500, 8000, 6500, 7500, 8000, 7500, 7500, 7500, 7000, 8500,
] as const;

/** Lento ≈ el doble de tiempo por escena (muy visible frente a Normal). */
export const SLOW_FACTOR = 2.1;

export type SceneGraphSlice = {
  pulseNodes: FlowNodeId[];
  activeEdgeId: string | null;
  colaBadge: number;
};

export const SCENE_GRAPH: SceneGraphSlice[] = [
  { pulseNodes: ["recepcion"], activeEdgeId: null, colaBadge: 0 },
  { pulseNodes: ["recepcion"], activeEdgeId: null, colaBadge: 0 },
  { pulseNodes: ["facturacion"], activeEdgeId: "e-recep-fact", colaBadge: 1 },
  { pulseNodes: ["pantalla"], activeEdgeId: "e-fact-pantalla", colaBadge: 0 },
  { pulseNodes: ["facturacion"], activeEdgeId: null, colaBadge: 0 },
  { pulseNodes: ["medico", "pantalla"], activeEdgeId: "e-med-pantalla", colaBadge: 0 },
  { pulseNodes: ["medico", "recepcion"], activeEdgeId: "e-med-recepcion", colaBadge: 0 },
  { pulseNodes: ["recepcion", "facturacion"], activeEdgeId: "e-recep-fact", colaBadge: 1 },
  { pulseNodes: ["pantalla"], activeEdgeId: "e-fact-pantalla", colaBadge: 0 },
  { pulseNodes: ["facturacion"], activeEdgeId: null, colaBadge: 0 },
];

export function sceneDurationMs(sceneIndex: number, slow: boolean): number {
  const base = SCENE_MS_NORMAL[sceneIndex] ?? 7000;
  return slow ? Math.round(base * SLOW_FACTOR) : base;
}

/** Escala duraciones de animación SVG (1 = normal, >1 = más lento). */
export function sceneAnimationScale(slow: boolean): number {
  return slow ? SLOW_FACTOR : 1;
}

export const SCENE_COUNT = SCENE_MS_NORMAL.length;