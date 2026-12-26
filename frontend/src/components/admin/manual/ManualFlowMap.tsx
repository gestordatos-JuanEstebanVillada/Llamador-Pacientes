import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type NodeProps,
  Handle,
  Position,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Building2,
  ConciergeBell,
  Stethoscope,
  Tv,
  UserCheck,
  type LucideIcon,
} from "lucide-react";

export type FlowNodeId = "admin" | "recepcion" | "facturacion" | "medico" | "pantalla";

type FlowNodeData = {
  label: string;
  subtitle: string;
  icon: LucideIcon;
  badge?: string;
  pulse: boolean;
  onSelect: (id: FlowNodeId) => void;
};

function FlowCardNode({ id, data }: NodeProps<Node<FlowNodeData>>) {
  const Icon = data.icon;
  return (
    <button
      type="button"
      onClick={() => data.onSelect(id as FlowNodeId)}
      className={`group relative w-[192px] cursor-pointer rounded-2xl border bg-white px-3.5 py-3.5 text-left shadow-lg transition ${
        data.pulse
          ? "border-rose-400 shadow-rose-500/30 ring-2 ring-rose-400/60 animate-pulse"
          : "border-slate-200/90 hover:border-rose-300 hover:shadow-xl"
      }`}
    >
      <Handle type="target" position={Position.Top} id="t" className="!h-0 !w-0 !border-0 !opacity-0" />
      <Handle type="target" position={Position.Left} id="l" className="!h-0 !w-0 !border-0 !opacity-0" />
      <Handle
        type="target"
        position={Position.Top}
        id="tl"
        style={{ left: "26%" }}
        className="!h-0 !w-0 !border-0 !opacity-0"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="tr"
        style={{ left: "74%" }}
        className="!h-0 !w-0 !border-0 !opacity-0"
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="rb"
        style={{ left: "42%" }}
        className="!h-0 !w-0 !border-0 !opacity-0"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bl"
        style={{ left: "20%" }}
        className="!h-0 !w-0 !border-0 !opacity-0"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bc"
        style={{ left: "50%" }}
        className="!h-0 !w-0 !border-0 !opacity-0"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="br"
        style={{ left: "80%" }}
        className="!h-0 !w-0 !border-0 !opacity-0"
      />
      <Handle type="source" position={Position.Bottom} id="b" className="!h-0 !w-0 !border-0 !opacity-0" />
      <Handle type="source" position={Position.Right} id="r" className="!h-0 !w-0 !border-0 !opacity-0" />
      <Handle
        type="source"
        position={Position.Bottom}
        id="b-left"
        style={{ left: "32%" }}
        className="!h-0 !w-0 !border-0 !opacity-0"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="ret-low"
        style={{ left: "18%" }}
        className="!h-0 !w-0 !border-0 !opacity-0"
      />
      <div className="flex items-start gap-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold leading-tight text-slate-900">{data.label}</p>
          <p className="mt-1 text-[10px] leading-snug text-slate-500">{data.subtitle}</p>
        </div>
      </div>
      {data.badge ? (
        <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
          {data.badge}
        </span>
      ) : null}
    </button>
  );
}

const nodeTypes = { flowCard: memo(FlowCardNode) };

/** Layout amplio para `fitView` con padding ~0.12 sin amontonar etiquetas. */
const POSITIONS: Record<FlowNodeId, { x: number; y: number }> = {
  admin: { x: 318, y: 0 },
  recepcion: { x: 0, y: 172 },
  facturacion: { x: 328, y: 172 },
  medico: { x: 656, y: 172 },
  pantalla: { x: 318, y: 352 },
};

const labelBg = {
  labelBgPadding: [6, 4] as [number, number],
  labelBgBorderRadius: 6,
  labelBgStyle: { fill: "#1e293b", fillOpacity: 0.92 },
  labelStyle: { fill: "#f1f5f9", fontSize: 10, fontWeight: 600 },
};

const FIT_PADDING = 0.12;

/** Si `fitView` falla, el lienzo sigue visible con este encuadre. */
const FALLBACK_VIEWPORT = { x: 24, y: 16, zoom: 0.76 };

type Props = {
  simPulseNodes: FlowNodeId[];
  simActiveEdgeId: string | null;
  colaBadge: number;
  onNodeClick: (id: FlowNodeId) => void;
};

function ManualFlowMapInner({ simPulseNodes, simActiveEdgeId, colaBadge, onNodeClick }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { fitView, getViewport, setViewport } = useReactFlow();
  const savedViewport = useRef(FALLBACK_VIEWPORT);
  const lastSize = useRef({ w: 0, h: 0 });
  const fittedOnce = useRef(false);
  const onNodeClickRef = useRef(onNodeClick);
  onNodeClickRef.current = onNodeClick;

  const safeRefit = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (w < 50 || h < 50) return;

    const dw = Math.abs(w - lastSize.current.w);
    const dh = Math.abs(h - lastSize.current.h);
    if (fittedOnce.current && dw < 5 && dh < 5) return;
    lastSize.current = { w, h };

    requestAnimationFrame(() => {
      try {
        void fitView({ padding: FIT_PADDING, duration: 0 });
        const vp = getViewport();
        const ok =
          Number.isFinite(vp.x) &&
          Number.isFinite(vp.y) &&
          Number.isFinite(vp.zoom) &&
          vp.zoom > 0.04 &&
          vp.zoom < 5;
        if (ok) {
          savedViewport.current = vp;
          fittedOnce.current = true;
        } else {
          setViewport(savedViewport.current);
        }
      } catch {
        setViewport(savedViewport.current);
      }
    });
  }, [fitView, getViewport, setViewport]);

  useEffect(() => {
    const boot = window.setTimeout(() => safeRefit(), 80);
    let resizeTimer: number | undefined;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => safeRefit(), 200);
    };
    window.addEventListener("resize", onResize);

    const el = containerRef.current;
    let ro: ResizeObserver | undefined;
    if (el && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => safeRefit(), 200);
      });
      ro.observe(el);
    }

    return () => {
      window.clearTimeout(boot);
      window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      ro?.disconnect();
    };
  }, [safeRefit]);

  const onSelect = useCallback((id: FlowNodeId) => {
    onNodeClickRef.current(id);
  }, []);

  const onFlowNodeClick = useCallback<NodeMouseHandler<Node<FlowNodeData>>>(
    (_, node) => {
      onNodeClickRef.current(node.id as FlowNodeId);
    },
    [],
  );

  const nodes: Node<FlowNodeData>[] = useMemo(
    () => [
      {
        id: "admin",
        type: "flowCard",
        position: POSITIONS.admin,
        data: {
          label: "Admin",
          subtitle: "Configura Llamador y Digiturno",
          icon: Building2,
          pulse: simPulseNodes.includes("admin"),
          onSelect,
        },
      },
      {
        id: "recepcion",
        type: "flowCard",
        position: POSITIONS.recepcion,
        data: {
          label: "Recepción",
          subtitle: "Emite fichas y consulta cédula",
          icon: ConciergeBell,
          pulse: simPulseNodes.includes("recepcion"),
          onSelect,
        },
      },
      {
        id: "facturacion",
        type: "flowCard",
        position: POSITIONS.facturacion,
        data: {
          label: "Facturación / Autorizaciones",
          subtitle: "Cola, ventanilla CM y Autorizaciones",
          icon: UserCheck,
          badge: colaBadge > 0 ? String(colaBadge) : undefined,
          pulse: simPulseNodes.includes("facturacion"),
          onSelect,
        },
      },
      {
        id: "medico",
        type: "flowCard",
        position: POSITIONS.medico,
        data: {
          label: "Llamador del Médico",
          subtitle: "Agenda y consultorio",
          icon: Stethoscope,
          pulse: simPulseNodes.includes("medico"),
          onSelect,
        },
      },
      {
        id: "pantalla",
        type: "flowCard",
        position: POSITIONS.pantalla,
        data: {
          label: "Pantalla TV",
          subtitle: "Llamados y video en vivo",
          icon: Tv,
          pulse: simPulseNodes.includes("pantalla"),
          onSelect,
        },
      },
    ],
    [simPulseNodes, colaBadge, onSelect],
  );

  const edgeStyle = (id: string, base: string, active: string, width: number) => ({
    stroke: simActiveEdgeId === id ? active : base,
    strokeWidth: simActiveEdgeId === id ? width + 1.5 : width,
  });

  const edges: Edge[] = useMemo(
    () => [
      {
        id: "e-admin-recepcion",
        source: "admin",
        target: "recepcion",
        sourceHandle: "bl",
        targetHandle: "t",
        type: "smoothstep",
        pathOptions: { offset: 28, borderRadius: 18 },
        label: "Configura",
        ...labelBg,
        style: { ...edgeStyle("e-admin-recepcion", "#64748b", "#94a3b8", 1.5), strokeDasharray: "7 5" },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#64748b", width: 14, height: 14 },
      },
      {
        id: "e-admin-facturacion",
        source: "admin",
        target: "facturacion",
        sourceHandle: "bc",
        targetHandle: "t",
        type: "smoothstep",
        pathOptions: { offset: 12, borderRadius: 14 },
        label: "Configura",
        ...labelBg,
        style: { stroke: "#64748b", strokeWidth: 1.5, strokeDasharray: "7 5" },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#64748b", width: 14, height: 14 },
      },
      {
        id: "e-admin-medico",
        source: "admin",
        target: "medico",
        sourceHandle: "br",
        targetHandle: "t",
        type: "smoothstep",
        pathOptions: { offset: 28, borderRadius: 18 },
        label: "Configura",
        ...labelBg,
        style: { stroke: "#64748b", strokeWidth: 1.5, strokeDasharray: "7 5" },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#64748b", width: 14, height: 14 },
      },
      {
        id: "e-recep-fact",
        source: "recepcion",
        target: "facturacion",
        sourceHandle: "r",
        targetHandle: "l",
        type: "smoothstep",
        pathOptions: { offset: 36, borderRadius: 20 },
        animated: simActiveEdgeId === "e-recep-fact",
        label: "Envía ficha",
        labelShowBg: true,
        labelBgPadding: [8, 5],
        labelBgBorderRadius: 8,
        labelBgStyle: { fill: "#334155" },
        labelStyle: { fill: "#f8fafc", fontSize: 10, fontWeight: 700 },
        style: edgeStyle("e-recep-fact", "#94a3b8", "#fb7185", 2),
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: simActiveEdgeId === "e-recep-fact" ? "#e11d48" : "#94a3b8",
          width: 18,
          height: 18,
        },
      },
      {
        id: "e-fact-pantalla",
        source: "facturacion",
        target: "pantalla",
        sourceHandle: "b-left",
        targetHandle: "tl",
        type: "smoothstep",
        pathOptions: { offset: 24, borderRadius: 16 },
        animated: simActiveEdgeId === "e-fact-pantalla",
        label: "Llamado ventanilla",
        labelShowBg: true,
        labelBgPadding: [8, 5],
        labelBgBorderRadius: 8,
        labelBgStyle: { fill: "#9f1239" },
        labelStyle: { fill: "#fff1f2", fontSize: 10, fontWeight: 700 },
        style: edgeStyle("e-fact-pantalla", "#f43f5e", "#fb7185", 2.5),
        markerEnd: { type: MarkerType.ArrowClosed, color: "#e11d48", width: 18, height: 18 },
      },
      {
        id: "e-med-pantalla",
        source: "medico",
        target: "pantalla",
        sourceHandle: "b",
        targetHandle: "tr",
        type: "smoothstep",
        pathOptions: { offset: 24, borderRadius: 16 },
        animated: simActiveEdgeId === "e-med-pantalla",
        label: "Llamado consultorio",
        labelShowBg: true,
        labelBgPadding: [8, 5],
        labelBgBorderRadius: 8,
        labelBgStyle: { fill: "#0f766e" },
        labelStyle: { fill: "#ecfdf5", fontSize: 10, fontWeight: 700 },
        style: edgeStyle("e-med-pantalla", "#14b8a6", "#2dd4bf", 2.5),
        markerEnd: { type: MarkerType.ArrowClosed, color: "#0f766e", width: 18, height: 18 },
      },
      {
        id: "e-med-recepcion",
        source: "medico",
        target: "recepcion",
        sourceHandle: "ret-low",
        targetHandle: "rb",
        type: "smoothstep",
        pathOptions: { offset: 110, borderRadius: 40 },
        animated: simActiveEdgeId === "e-med-recepcion",
        label: "Vuelve por autorización",
        labelShowBg: true,
        labelBgPadding: [8, 5],
        labelBgBorderRadius: 8,
        labelBgStyle: {
          fill: simActiveEdgeId === "e-med-recepcion" ? "#78350f" : "#1e293b",
          fillOpacity: simActiveEdgeId === "e-med-recepcion" ? 0.95 : 0.35,
        },
        labelStyle: {
          fill: simActiveEdgeId === "e-med-recepcion" ? "#fef3c7" : "#64748b",
          fontSize: 10,
          fontWeight: 700,
        },
        style: {
          ...edgeStyle("e-med-recepcion", "#475569", "#f59e0b", 2),
          strokeDasharray: "8 6",
          opacity: simActiveEdgeId === "e-med-recepcion" ? 1 : 0.35,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: simActiveEdgeId === "e-med-recepcion" ? "#f59e0b" : "#64748b",
          width: 16,
          height: 16,
        },
      },
    ],
    [simActiveEdgeId],
  );

  return (
    <div
      ref={containerRef}
      className="relative h-[min(360px,40vh)] w-full min-h-[300px] [&_.react-flow__pane]:!cursor-default [&_.react-flow__node]:!cursor-default"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={onFlowNodeClick}
        onlyRenderVisibleElements={false}
        defaultViewport={FALLBACK_VIEWPORT}
        panOnDrag={false}
        panOnScroll={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        selectionOnDrag={false}
        autoPanOnNodeFocus={false}
        autoPanOnConnect={false}
        preventScrolling={false}
        proOptions={{ hideAttribution: true }}
        style={{ background: "transparent" }}
        className="rounded-xl"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#475569" />
      </ReactFlow>
    </div>
  );
}

function flowMapPropsEqual(prev: Props, next: Props): boolean {
  return (
    prev.colaBadge === next.colaBadge &&
    prev.simActiveEdgeId === next.simActiveEdgeId &&
    prev.simPulseNodes.length === next.simPulseNodes.length &&
    prev.simPulseNodes.every((n, i) => n === next.simPulseNodes[i]) &&
    prev.onNodeClick === next.onNodeClick
  );
}

const ManualFlowMapMemo = memo(function ManualFlowMapComponent(props: Props) {
  return (
    <ReactFlowProvider>
      <ManualFlowMapInner {...props} />
    </ReactFlowProvider>
  );
}, flowMapPropsEqual);

export const ManualFlowMap = ManualFlowMapMemo;

export function FlowMapLegend() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-2 py-2 text-[10px] text-slate-400">
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-slate-500" />
        Configura (Admin)
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-1 w-6 rounded bg-rose-500" />
        Envía ficha / Llamado ventanilla
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-1 w-6 rounded bg-teal-500" />
        Llamado consultorio
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-amber-500/80" />
        Vuelve por autorización (escena 7)
      </span>
    </div>
  );
}