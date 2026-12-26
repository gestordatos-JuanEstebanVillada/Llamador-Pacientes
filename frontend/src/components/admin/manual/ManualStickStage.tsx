import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

import { DEMO_CEDULA, FICHA_AU, FICHA_CM, SCENE_SUBTITLES } from "./manualSimulation";

export { SCENE_TITLES } from "./manualSimulation";

const STROKE = {
  patient: "#f8fafc",
  recep: "#fda4af",
  fact: "#c084fc",
  auto: "#f472b6",
  medico: "#2dd4bf",
};

function Stick({
  x,
  y,
  scale = 1,
  color = STROKE.patient,
  walking = false,
  walkSpeed = 0.55,
  variant = "patient",
  flip = false,
}: {
  x: number;
  y: number;
  scale?: number;
  color?: string;
  walking?: boolean;
  walkSpeed?: number;
  variant?: "patient" | "recep" | "fact" | "auto" | "medico";
  flip?: boolean;
}) {
  const leg = walking ? { rotate: [18, -18, 18] } : { rotate: 0 };
  const arm = walking ? { rotate: [-22, 22, -22] } : { rotate: 0 };
  return (
    <motion.g
      transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}
      initial={false}
    >
      <circle cx={0} cy={-22} r={7} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
      <line x1={0} y1={-15} x2={0} y2={4} stroke={color} strokeWidth={2.5} strokeLinecap="round" />
      <motion.line
        x1={0}
        y1={-10}
        x2={-10}
        y2={2}
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        style={{ originX: "0px", originY: "-10px" }}
        animate={arm}
        transition={{ repeat: walking ? Infinity : 0, duration: walkSpeed }}
      />
      <motion.line
        x1={0}
        y1={-10}
        x2={10}
        y2={2}
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        style={{ originX: "0px", originY: "-10px" }}
        animate={arm}
        transition={{ repeat: walking ? Infinity : 0, duration: walkSpeed, delay: walkSpeed * 0.22 }}
      />
      <motion.line
        x1={0}
        y1={4}
        x2={-8}
        y2={22}
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        style={{ originX: "0px", originY: "4px" }}
        animate={leg}
        transition={{ repeat: walking ? Infinity : 0, duration: walkSpeed }}
      />
      <motion.line
        x1={0}
        y1={4}
        x2={8}
        y2={22}
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        style={{ originX: "0px", originY: "4px" }}
        animate={leg}
        transition={{ repeat: walking ? Infinity : 0, duration: walkSpeed, delay: walkSpeed * 0.22 }}
      />
      {variant === "medico" && (
        <path d="M -4 -26 Q 0 -30 4 -26" fill="none" stroke="#14b8a6" strokeWidth={2} />
      )}
    </motion.g>
  );
}

function SoundWaves({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 1, 2].map((i) => (
        <motion.path
          key={i}
          d={`M ${8 + i * 6} 0 Q ${14 + i * 6} -6 ${20 + i * 6} 0`}
          fill="none"
          stroke="#fbbf24"
          strokeWidth={1.5}
          strokeLinecap="round"
          animate={{ opacity: [0.25, 1, 0.25] }}
          transition={{ repeat: Infinity, duration: 1.3, delay: i * 0.18 }}
        />
      ))}
    </g>
  );
}

function TvScreen({
  x,
  y,
  line1,
  line2,
  origin,
}: {
  x: number;
  y: number;
  line1: string;
  line2: string;
  origin: string;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={0} y={0} width={128} height={72} rx={6} fill="#0f172a" stroke="#334155" strokeWidth={2} />
      <rect x={8} y={8} width={112} height={46} rx={4} fill="#1e293b" />
      <text x={64} y={28} textAnchor="middle" fill="#fde047" fontSize={10} fontWeight="bold">
        {line1}
      </text>
      <text x={64} y={42} textAnchor="middle" fill="#cbd5e1" fontSize={8}>
        {line2}
      </text>
      <text x={64} y={64} textAnchor="middle" fill="#94a3b8" fontSize={7}>
        {origin}
      </text>
      <SoundWaves x={108} y={20} />
    </g>
  );
}

type Props = {
  scene: number;
  showComplete: boolean;
  timerSec: number;
  timerMode: "cm" | "au" | null;
  /** 1 = normal; ~2 en ritmo Lento (sincronizado con duración de escena). */
  animScale?: number;
  onRepeat?: () => void;
};

export function ManualStickStage({
  scene,
  showComplete,
  timerSec,
  timerMode,
  animScale = 1,
  onRepeat,
}: Props) {
  const reduce = useReducedMotion();
  const walk = !reduce;
  const s = Math.max(1, animScale);
  const dur = (sec: number) => (reduce ? 0 : sec * s);
  const walkSpeed = 0.55 * s;

  return (
    <div className="border-t border-slate-700/60 bg-slate-900/40 px-3 py-3">
      <p className="text-center text-[11px] font-medium leading-relaxed text-slate-300">
        {showComplete
          ? "Autorizaciones mide su propio tiempo de atención independiente al de Facturación (CM)."
          : SCENE_SUBTITLES[scene] ?? ""}
      </p>
      <svg viewBox="0 0 480 140" className="mt-2 h-[min(140px,18vh)] w-full" aria-hidden>
        <rect x={0} y={108} width={480} height={4} rx={2} fill="#334155" />
        <AnimatePresence mode="wait">
          {!showComplete && scene === 0 && (
            <SceneWrap k="s0">
              <motion.g animate={{ x: reduce ? 90 : [24, 90] }} transition={{ duration: dur(4.2) }}>
                <Stick x={0} y={86} walking={walk} walkSpeed={walkSpeed} color={STROKE.patient} />
              </motion.g>
              <rect x={210} y={64} width={88} height={44} rx={4} fill="#1e293b" stroke="#475569" />
              <Stick x={254} y={86} variant="recep" color={STROKE.recep} />
            </SceneWrap>
          )}
          {!showComplete && scene === 1 && (
            <SceneWrap k="s1">
              <Stick x={100} y={86} variant="recep" color={STROKE.recep} />
              <Stick x={168} y={86} color={STROKE.patient} />
              <rect x={248} y={18} width={128} height={40} rx={8} fill="#fff" />
              <text x={258} y={34} fill="#334155" fontSize={9} fontWeight="bold">
                CC {DEMO_CEDULA}
              </text>
              <text x={258} y={48} fill="#64748b" fontSize={8}>
                Datos · Cita · Sede (solo lectura)
              </text>
              <motion.g
                animate={{ y: reduce ? 58 : [0, 58] }}
                transition={{ delay: dur(2.8), duration: dur(1.4) }}
              >
                <rect x={308} y={58} width={52} height={30} rx={4} fill="#be123c" />
                <text x={334} y={72} textAnchor="middle" fill="#fff" fontSize={9} fontWeight="bold">
                  {FICHA_CM}
                </text>
                <text x={334} y={82} textAnchor="middle" fill="#fecdd3" fontSize={7}>
                  CM = Citas Médicas
                </text>
              </motion.g>
            </SceneWrap>
          )}
          {!showComplete && scene === 2 && (
            <SceneWrap k="s2">
              <motion.g animate={{ x: reduce ? 300 : [110, 300] }} transition={{ duration: dur(4) }}>
                <Stick x={0} y={86} walking={walk} walkSpeed={walkSpeed} color={STROKE.patient} />
                <text x={-6} y={70} fill="#fda4af" fontSize={9} fontWeight="bold">
                  {FICHA_CM}
                </text>
              </motion.g>
              <rect x={330} y={56} width={118} height={52} rx={4} fill="#1e293b" stroke="#e11d48" strokeWidth={1.5} />
              <text x={389} y={74} textAnchor="middle" fill="#fda4af" fontSize={9} fontWeight="bold">
                Vent. 1 · CM
              </text>
              <text x={389} y={88} textAnchor="middle" fill="#fca5a5" fontSize={8}>
                Cola (1)
              </text>
            </SceneWrap>
          )}
          {!showComplete && scene === 3 && (
            <SceneWrap k="s3">
              <Stick x={72} y={86} variant="fact" color={STROKE.fact} />
              <text x={58} y={58} fill="#e9d5ff" fontSize={7} fontWeight="bold">
                Vent. 1 (CM)
              </text>
              <rect x={52} y={62} width={44} height={18} rx={4} fill="#4ade80" />
              <text x={74} y={75} textAnchor="middle" fill="#14532d" fontSize={8} fontWeight="bold">
                Llamar
              </text>
              <TvScreen
                x={290}
                y={22}
                line1={FICHA_CM}
                line2="Vent. 1 · Citas Médicas (CM)"
                origin="Facturación · TTS"
              />
              <Stick x={200} y={86} color={STROKE.patient} />
            </SceneWrap>
          )}
          {!showComplete && scene === 4 && (
            <SceneWrap k="s4">
              <Stick x={130} y={86} color={STROKE.patient} />
              <Stick x={220} y={86} variant="fact" color={STROKE.fact} flip />
              <text x={208} y={58} fill="#e9d5ff" fontSize={7}>
                Vent. 1 · CM
              </text>
              <TimerBox
                label="Tiempo Facturación (CM)"
                value={`00:0${Math.min(timerSec, 5)}`}
                done={timerMode === "cm" && timerSec >= 5}
              />
            </SceneWrap>
          )}
          {!showComplete && scene === 5 && (
            <SceneWrap k="s5">
              <Stick x={60} y={86} variant="medico" color={STROKE.medico} />
              <text x={36} y={58} fill="#99f6e4" fontSize={7}>
                Consultorio 4
              </text>
              <TvScreen
                x={268}
                y={18}
                line1="Paciente"
                line2="Consultorio 4"
                origin="Origen: Médico · TTS"
              />
              <motion.g animate={{ x: reduce ? 190 : [190, 110] }} transition={{ duration: dur(3.6) }}>
                <Stick x={0} y={86} walking={walk} walkSpeed={walkSpeed} color={STROKE.patient} />
              </motion.g>
            </SceneWrap>
          )}
          {!showComplete && scene === 6 && (
            <SceneWrap k="s6">
              <Stick x={88} y={86} variant="medico" color={STROKE.medico} />
              <rect x={118} y={28} width={120} height={28} rx={6} fill="#fff" />
              <text x={128} y={44} fill="#334155" fontSize={8} fontWeight="bold">
                Orden · Requiere autorización
              </text>
              <motion.g animate={{ x: reduce ? 220 : [220, 80] }} transition={{ duration: dur(4.2) }}>
                <Stick x={0} y={86} walking={walk} walkSpeed={walkSpeed} color={STROKE.patient} flip />
              </motion.g>
              <rect x={12} y={64} width={72} height={40} rx={4} fill="#1e293b" stroke="#f59e0b" strokeWidth={1} />
              <Stick x={48} y={86} variant="recep" color={STROKE.recep} />
            </SceneWrap>
          )}
          {!showComplete && scene === 7 && (
            <SceneWrap k="s7">
              <Stick x={48} y={86} variant="recep" color={STROKE.recep} />
              <Stick x={108} y={86} color={STROKE.patient} />
              <rect x={200} y={20} width={110} height={32} rx={6} fill="#fff" />
              <text x={210} y={36} fill="#334155" fontSize={8} fontWeight="bold">
                CC {DEMO_CEDULA}
              </text>
              <motion.g
                animate={{ y: reduce ? 52 : [0, 52] }}
                transition={{ delay: dur(2.5), duration: dur(1.2) }}
              >
                <rect x={248} y={52} width={48} height={28} rx={4} fill="#9d174d" />
                <text x={272} y={66} textAnchor="middle" fill="#fff" fontSize={9} fontWeight="bold">
                  {FICHA_AU}
                </text>
                <text x={272} y={76} textAnchor="middle" fill="#fbcfe8" fontSize={6}>
                  Autorización
                </text>
              </motion.g>
              <rect x={340} y={58} width={100} height={44} rx={4} fill="#1e293b" stroke="#e11d48" />
              <text x={390} y={78} textAnchor="middle" fill="#fbcfe8" fontSize={8}>
                Cola Aut. (1)
              </text>
            </SceneWrap>
          )}
          {!showComplete && scene === 8 && (
            <SceneWrap k="s8">
              <Stick x={70} y={86} variant="auto" color={STROKE.auto} />
              <text x={48} y={58} fill="#fbcfe8" fontSize={7} fontWeight="bold">
                Vent. 2 · Aut.
              </text>
              <rect x={50} y={62} width={44} height={18} rx={4} fill="#4ade80" />
              <text x={72} y={75} textAnchor="middle" fill="#14532d" fontSize={8} fontWeight="bold">
                Llamar
              </text>
              <TvScreen
                x={288}
                y={20}
                line1={FICHA_AU}
                line2="Vent. 2 · Autorizaciones"
                origin="Facturación · TTS"
              />
              <Stick x={190} y={86} color={STROKE.patient} />
            </SceneWrap>
          )}
          {!showComplete && scene === 9 && (
            <SceneWrap k="s9">
              <Stick x={120} y={86} color={STROKE.patient} />
              <Stick x={210} y={86} variant="auto" color={STROKE.auto} flip />
              <TimerBox
                label="Tiempo Autorización"
                value={`00:0${Math.min(timerSec, 4)}`}
                done={timerMode === "au" && timerSec >= 4}
              />
            </SceneWrap>
          )}
          {showComplete && (
            <motion.g key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <text x={240} y={52} textAnchor="middle" fill="#fda4af" fontSize={13} fontWeight="bold">
                ¡Recorrido completado!
              </text>
              <SummaryChip x={70} y={68} text="1) Facturación CM (Ventanilla 1)" />
              <SummaryChip x={70} y={92} text="2) Autorización (turno nuevo, tiempo aparte)" />
            </motion.g>
          )}
        </AnimatePresence>
      </svg>
      {showComplete && onRepeat && (
        <motion.button
          type="button"
          className="mx-auto mt-2 flex rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white"
          onClick={onRepeat}
          whileTap={{ scale: 0.98 }}
        >
          Repetir simulación
        </motion.button>
      )}
    </div>
  );
}

function SceneWrap({ k, children }: { k: string; children: ReactNode }) {
  return (
    <motion.g key={k} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      {children}
    </motion.g>
  );
}

function TimerBox({ label, value, done }: { label: string; value: string; done: boolean }) {
  return (
    <>
      <rect x={296} y={22} width={116} height={36} rx={6} fill="#0f172a" stroke="#64748b" />
      <text x={354} y={36} textAnchor="middle" fill="#94a3b8" fontSize={7}>
        {label}
      </text>
      <text x={354} y={52} textAnchor="middle" fill="#f8fafc" fontSize={12} fontWeight="bold">
        {value}
      </text>
      {done && (
        <motion.text
          x={354}
          y={78}
          textAnchor="middle"
          fill="#4ade80"
          fontSize={10}
          fontWeight="bold"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          ✓ Finalizada
        </motion.text>
      )}
    </>
  );
}

function SummaryChip({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <>
      <rect x={x} y={y} width={280} height={18} rx={9} fill="#1e293b" stroke="#475569" />
      <text x={x + 140} y={y + 12} textAnchor="middle" fill="#e2e8f0" fontSize={8}>
        {text}
      </text>
    </>
  );
}