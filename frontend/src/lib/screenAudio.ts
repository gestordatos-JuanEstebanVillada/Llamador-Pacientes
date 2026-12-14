/** Duración aproximada del timbre generado con Web Audio API (ms). */
const WEB_AUDIO_CHIME_MS = 980;

/** Pausa entre la primera y la segunda mención TTS (ms). */
export const TTS_REPEAT_PAUSE_MS = 600;

/** Espera tras cancel() antes de hablar (evita doble locución en Chrome). */
const POST_CANCEL_DELAY_MS = 80;

/** Invalida locuciones en curso al incrementar (nueva llamada / cancel). */
let activeSpeechGeneration = 0;

/** Resuelve la promesa activa de `speakPatientCallAsync` si cancel() no dispara onend. */
let pendingSpeechAbort: (() => void) | null = null;

function abortPendingSpeech(): void {
  pendingSpeechAbort?.();
  pendingSpeechAbort = null;
}

const MAX_TTS_PASSES = 2;

/** Velocidad TTS para nombres en español latino. */
const TTS_SPEECH_RATE = 0.95;

export async function resumeAudioContext(ctx: AudioContext): Promise<void> {
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
}

const PREFERRED_SPANISH_VOICE_LANGS = ["es-co", "es-us", "es-mx", "es-419", "es-es"] as const;

const DEFAULT_TTS_LANG = "es-CO";

const VOICES_WAIT_MS = 2_500;

let voicesRef: SpeechSynthesisVoice[] = [];

function isSpanishVoice(v: SpeechSynthesisVoice): boolean {
  const lang = (v.lang || "").trim().toLowerCase();
  return lang.startsWith("es") && !lang.startsWith("en");
}

function syncVoicesRef(synth: SpeechSynthesis): void {
  const list = synth.getVoices().filter(isSpanishVoice);
  if (list.length > 0) {
    voicesRef = list;
  }
}

function getVoicesList(synth: SpeechSynthesis): SpeechSynthesisVoice[] {
  if (voicesRef.length > 0) return voicesRef;
  syncVoicesRef(synth);
  const fresh = synth.getVoices().filter(isSpanishVoice);
  if (fresh.length > 0) voicesRef = fresh;
  return voicesRef;
}

export function initScreenSpeechVoices(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  syncVoicesRef(window.speechSynthesis);
}

function waitForSpanishVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const ready = getVoicesList(synth);
  if (ready.length > 0) return Promise.resolve(ready);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener("voiceschanged", onVoicesChanged);
      window.clearTimeout(timer);
      resolve(getVoicesList(synth));
    };
    const onVoicesChanged = () => {
      syncVoicesRef(synth);
      if (getVoicesList(synth).length > 0) finish();
    };
    synth.addEventListener("voiceschanged", onVoicesChanged);
    synth.getVoices();
    const timer = window.setTimeout(finish, VOICES_WAIT_MS);
  });
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  const synth = window.speechSynthesis;
  syncVoicesRef(synth);
  synth.addEventListener("voiceschanged", () => syncVoicesRef(synth));
}

const PARTICULAS_NOMBRE = new Set(["de", "del", "la", "las", "los", "y", "e"]);

/** Restauración de tildes (clave sin acentos, minúsculas). */
const TTS_ACCENT_DICTIONARY: Record<string, string> = {
  maria: "María",
  lucia: "Lucía",
  sofia: "Sofía",
  rocio: "Rocío",
  dario: "Darío",
  matias: "Matías",
  elias: "Elías",
  isaias: "Isaías",
  tobias: "Tobías",
  estefania: "Estefanía",
  valeria: "Valeria",
  garcia: "García",
  mejia: "Mejía",
  diaz: "Díaz",
  arias: "Arias",
  chavarria: "Chavarría",
  echeverria: "Echeverría",
  berrio: "Berrío",
  rios: "Ríos",
  jose: "José",
  jesus: "Jesús",
  raul: "Raúl",
  saul: "Saúl",
  andres: "Andrés",
  angel: "Ángel",
  angela: "Ángela",
  cesar: "César",
  oscar: "Óscar",
  hector: "Héctor",
  victor: "Víctor",
  nestor: "Néstor",
  monica: "Mónica",
  veronica: "Verónica",
  martin: "Martín",
  simon: "Simón",
  joaquin: "Joaquín",
  sebastian: "Sebastián",
  nicolas: "Nicolás",
  tomas: "Tomás",
  fabian: "Fabián",
  julian: "Julián",
  adrian: "Adrián",
  german: "Germán",
  ivan: "Iván",
  ruben: "Rubén",
  efrain: "Efraín",
  ramon: "Ramón",
  alvaro: "Álvaro",
  ines: "Inés",
  belen: "Belén",
  noemi: "Noemí",
  rodriguez: "Rodríguez",
  martinez: "Martínez",
  gonzalez: "González",
  fernandez: "Fernández",
  hernandez: "Hernández",
  gomez: "Gómez",
  perez: "Pérez",
  sanchez: "Sánchez",
  ramirez: "Ramírez",
  jimenez: "Jiménez",
  lopez: "López",
  alvarez: "Álvarez",
  gutierrez: "Gutiérrez",
  velasquez: "Velásquez",
  vasquez: "Vásquez",
  benitez: "Benítez",
  cortes: "Cortés",
  suarez: "Suárez",
  nunez: "Núñez",
  munoz: "Muñoz",
  cardenas: "Cárdenas",
  bermudez: "Bermúdez",
  mendez: "Méndez",
  chavez: "Chávez",
  ordonez: "Ordóñez",
  patino: "Patiño",
  castano: "Castaño",
  pena: "Peña",
  acuna: "Acuña",
  avila: "Ávila",
  davila: "Dávila",
  cordoba: "Córdoba",
  botero: "Botero",
  quintero: "Quintero",
  giraldo: "Giraldo",
  restrepo: "Restrepo",
  jaramillo: "Jaramillo",
  ocampo: "Ocampo",
  arango: "Arango",
};

function dictionaryKey(word: string): string {
  return word
    .toLocaleLowerCase("es-CO")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function restoreWordAccents(titleWord: string, index: number): string {
  const key = dictionaryKey(titleWord);
  if (TTS_ACCENT_DICTIONARY[key]) return TTS_ACCENT_DICTIONARY[key];
  const lower = titleWord.toLocaleLowerCase("es-CO");
  if (index > 0 && PARTICULAS_NOMBRE.has(lower)) return lower;
  if (!titleWord) return titleWord;
  return titleWord.charAt(0).toLocaleUpperCase("es-CO") + titleWord.slice(1).toLocaleLowerCase("es-CO");
}

/**
 * Formato fonético solo para audio (no altera lo mostrado en pantalla).
 */
export function formatearNombreParaVoz(texto: string): string {
  return texto
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word, index) => {
      const stripped = word.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/g, "");
      if (!stripped) return word;
      const title =
        stripped.charAt(0).toLocaleUpperCase("es-CO") + stripped.slice(1).toLocaleLowerCase("es-CO");
      return restoreWordAccents(title, index);
    })
    .join(" ");
}

/**
 * Limpia texto auxiliar (ventanilla, etc.) sin forzar minúsculas globales.
 */
export function normalizeForTTS(text: string): string {
  let s = text.trim().toLowerCase();
  s = s.replace(/th/g, "t");
  s = s.replace(/ph/g, "f");
  s = s.replace(/[^a-záéíóúüñ0-9\s]/gi, "");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

/** @deprecated Usar `formatearNombreParaVoz`. */
export function formatPatientNameForTTS(paciente: string): string {
  return formatearNombreParaVoz(paciente);
}

let lockedPatientVoice: SpeechSynthesisVoice | null = null;

function pickSpanishVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  const voices = getVoicesList(synth);
  const allVoices = voices.length > 0 ? voices : synth.getVoices().filter(isSpanishVoice);

  if (
    lockedPatientVoice &&
    allVoices.some((v) => v.voiceURI === lockedPatientVoice!.voiceURI && isSpanishVoice(v))
  ) {
    return lockedPatientVoice;
  }

  if (allVoices.length === 0) return null;

  let chosen: SpeechSynthesisVoice | null = null;
  for (const prefix of PREFERRED_SPANISH_VOICE_LANGS) {
    const match = allVoices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (match) {
      chosen = match;
      break;
    }
  }
  if (!chosen) chosen = allVoices[0] ?? null;
  lockedPatientVoice = chosen;
  return chosen;
}

function utteranceLangForVoice(voice: SpeechSynthesisVoice | null): string {
  const lang = voice?.lang?.trim();
  if (lang && lang.toLowerCase().startsWith("es")) return lang;
  return DEFAULT_TTS_LANG;
}

export function buildPatientCallSpeechPhrase(paciente: string, consultorio: string): string {
  const nombreParaVoz = formatearNombreParaVoz(paciente);
  const consultorioParaVoz = consultorio.trim();
  return `Paciente, ${nombreParaVoz}, por favor dirigirse al consultorio ${consultorioParaVoz}.`;
}

export type SpeakPatientCallOptions = {
  /** Si coincide con la última locución completada o en curso con la misma clave, no repite. */
  dedupeKey?: string;
  /** Invalida callbacks de locuciones anteriores (p. ej. desde PantallaView). */
  sessionId?: number;
};

let lastPatientSpeechDedupeKey: string | null = null;

/** @deprecated Usar buildPatientCallSpeechPhrase; conservado por compatibilidad. */
export function buildPatientCallSpeechText(paciente: string, consultorio: string): string {
  return buildPatientCallSpeechPhrase(paciente, consultorio);
}

export function cancelPatientSpeech(): void {
  activeSpeechGeneration += 1;
  lastPatientSpeechDedupeKey = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
  }
  abortPendingSpeech();
}

export function playDingDong(ctx: AudioContext): void {
  const t0 = ctx.currentTime;
  const playTone = (freq: number, start: number, duration: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  };
  playTone(660, t0, 0.35);
  playTone(880, t0 + 0.45, 0.45);
}

/** Pausa entre ding-dong y voz TTS en Digiturno. */
export const DIGITURNO_CHIME_TO_SPEECH_MS = 650;

export function playDingDongAsync(ctx: AudioContext): Promise<void> {
  return new Promise((resolve) => {
    void resumeAudioContext(ctx);

    const finishWebAudioChime = () => {
      playDingDong(ctx);
      window.setTimeout(resolve, WEB_AUDIO_CHIME_MS);
    };

    const ding = new Audio("/ding-dong.mp3");
    ding.onended = () => resolve();
    ding.onerror = finishWebAudioChime;

    ding.play().then(() => {}).catch(finishWebAudioChime);
  });
}

/** Separación mínima entre timbres Digiturno encadenados (ms). */
const DIGITURNO_CHIME_MIN_GAP_MS = 600;

let digiturnoChimeAudioCtx: AudioContext | null = null;
let digiturnoChimeTail: Promise<void> = Promise.resolve();
let lastDigiturnoChimeAt = 0;

function getDigiturnoChimeAudioContext(): AudioContext {
  if (!digiturnoChimeAudioCtx) {
    digiturnoChimeAudioCtx = new AudioContext();
  }
  return digiturnoChimeAudioCtx;
}

/**
 * Timbre Digiturno en canal aparte: no espera ni bloquea la cola TTS del llamador médico.
 * Varios timbres seguidos se encolan solo entre sí (~600 ms entre uno y otro).
 */
export function enqueueDigiturnoChimeAsync(): void {
  digiturnoChimeTail = digiturnoChimeTail
    .then(async () => {
      const now = Date.now();
      const wait = Math.max(0, lastDigiturnoChimeAt + DIGITURNO_CHIME_MIN_GAP_MS - now);
      if (wait > 0) await sleep(wait);
      const ctx = getDigiturnoChimeAudioContext();
      await resumeAudioContext(ctx);
      await playDingDongAsync(ctx);
      lastDigiturnoChimeAt = Date.now();
    })
    .catch(() => {
      lastDigiturnoChimeAt = Date.now();
    });
}

export function speakPatientCall(
  paciente: string,
  consultorio: string,
  onEnd?: () => void,
): void {
  void speakPatientCallAsync(paciente, consultorio).then(() => onEnd?.());
}

/**
 * Ding-Dong (externo) + exactamente 2 locuciones con 1 s entre ellas.
 * Una sola generación activa; contador de pasos estricto (máx. 2).
 */
export async function speakPatientCallAsync(
  paciente: string,
  consultorio: string,
  options?: SpeakPatientCallOptions,
): Promise<void> {
  if (!("speechSynthesis" in window)) {
    return;
  }

  const dedupeKey = options?.dedupeKey?.trim();
  if (dedupeKey && dedupeKey === lastPatientSpeechDedupeKey) {
    return;
  }
  if (dedupeKey) {
    lastPatientSpeechDedupeKey = dedupeKey;
  }

  abortPendingSpeech();

  const generation = options?.sessionId ?? ++activeSpeechGeneration;
  activeSpeechGeneration = generation;
  const synth = window.speechSynthesis;
  synth.cancel();
  synth.resume();

  await waitForSpanishVoices(synth);

  const text = buildPatientCallSpeechPhrase(paciente, consultorio);
  const voice = pickSpanishVoice(synth);
  const utteranceLang = utteranceLangForVoice(voice);

  await new Promise<void>((resolve) => {
    let passesCompleted = 0;
    let pauseTimer: number | null = null;
    let finished = false;
    let passInFlight = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      if (pendingSpeechAbort === finish) pendingSpeechAbort = null;
      if (pauseTimer !== null) window.clearTimeout(pauseTimer);
      resolve();
    };

    pendingSpeechAbort = finish;

    const runPass = () => {
      if (finished || passInFlight) return;
      if (generation !== activeSpeechGeneration) return finish();
      if (passesCompleted >= MAX_TTS_PASSES) return finish();

      passInFlight = true;
      let utteranceHandled = false;
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = utteranceLang;
      if (voice) utter.voice = voice;
      utter.rate = TTS_SPEECH_RATE;
      utter.pitch = 1;

      const onUtteranceDone = () => {
        if (utteranceHandled) return;
        utteranceHandled = true;
        passInFlight = false;
        if (generation !== activeSpeechGeneration) return finish();

        passesCompleted += 1;
        if (passesCompleted >= MAX_TTS_PASSES) return finish();

        pauseTimer = window.setTimeout(() => {
          pauseTimer = null;
          if (generation !== activeSpeechGeneration) return finish();
          runPass();
        }, TTS_REPEAT_PAUSE_MS);
      };

      utter.onend = onUtteranceDone;
      utter.onerror = onUtteranceDone;
      synth.resume();
      synth.speak(utter);
    };

    pauseTimer = window.setTimeout(() => {
      pauseTimer = null;
      if (generation !== activeSpeechGeneration) return finish();
      runPass();
    }, POST_CANCEL_DELAY_MS);
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function spellFichaForSpeech(codigoFicha: string): string {
  const raw = codigoFicha.trim().toUpperCase();
  const match = raw.match(/^([A-ZÁÉÍÓÚÑ]+)(\d+)$/);
  if (!match) return raw.split("").join(", ");
  const letters = match[1].split("").join(", ");
  const digits = match[2].split("").join(", ");
  return `${letters}, ${digits}`;
}

export function buildDigiturnoSpeechPhrase(codigoFicha: string, ventanilla: string): string {
  const ficha = spellFichaForSpeech(codigoFicha);
  const vent = normalizeForTTS(ventanilla);
  return `Ficha ${ficha}... pasar a ventanilla ${vent}.`;
}

/** Voz TTS de ficha Digiturno (ding-dong debe ejecutarse antes en la cola de audio). */
export async function speakDigiturnoCallAsync(codigoFicha: string, ventanillaNumero: string): Promise<void> {
  if (!("speechSynthesis" in window)) return;
  const text = buildDigiturnoSpeechPhrase(codigoFicha, ventanillaNumero);
  await speakPlainTextAsync(text);
}

async function speakPlainTextAsync(text: string): Promise<void> {
  abortPendingSpeech();
  const generation = ++activeSpeechGeneration;
  const synth = window.speechSynthesis;
  synth.cancel();
  synth.resume();
  await waitForSpanishVoices(synth);
  const voice = pickSpanishVoice(synth);
  const utteranceLang = utteranceLangForVoice(voice);

  await new Promise<void>((resolve) => {
    let passesCompleted = 0;
    let pauseTimer: number | null = null;
    let finished = false;
    let passInFlight = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      if (pendingSpeechAbort === finish) pendingSpeechAbort = null;
      if (pauseTimer !== null) window.clearTimeout(pauseTimer);
      resolve();
    };

    pendingSpeechAbort = finish;

    const runPass = () => {
      if (finished || passInFlight) return;
      if (generation !== activeSpeechGeneration) return finish();
      if (passesCompleted >= MAX_TTS_PASSES) return finish();

      passInFlight = true;
      let utteranceHandled = false;
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = utteranceLang;
      if (voice) utter.voice = voice;
      utter.rate = TTS_SPEECH_RATE;
      utter.pitch = 1;

      const onUtteranceDone = () => {
        if (utteranceHandled) return;
        utteranceHandled = true;
        passInFlight = false;
        if (generation !== activeSpeechGeneration) return finish();
        passesCompleted += 1;
        if (passesCompleted >= MAX_TTS_PASSES) return finish();
        pauseTimer = window.setTimeout(() => {
          pauseTimer = null;
          if (generation !== activeSpeechGeneration) return finish();
          runPass();
        }, TTS_REPEAT_PAUSE_MS);
      };

      utter.onend = onUtteranceDone;
      utter.onerror = onUtteranceDone;
      synth.resume();
      synth.speak(utter);
    };

    pauseTimer = window.setTimeout(() => {
      pauseTimer = null;
      if (generation !== activeSpeechGeneration) return finish();
      runPass();
    }, POST_CANCEL_DELAY_MS);
  });
}
