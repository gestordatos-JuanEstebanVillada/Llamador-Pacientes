import {
  DICCIONARIO_AMPLIADO_APELLIDOS,
  DICCIONARIO_AMPLIADO_FONETICA_AUDIO,
  DICCIONARIO_AMPLIADO_NOMBRES,
} from "./patientNamePhoneticsData";

/** Partículas de nombres compuestos (minúsculas). */
const PARTICULAS_NOMBRE = new Set(["de", "del", "la", "las", "los", "y", "e"]);

/** Palabras que terminan en vocal+y (diptongo español); no aplicar regla consonante+y→i. */
const DIPSONG_Y_FINAL = new Set(["ley", "rey", "muy", "soy", "hoy", "voy", "doy", "foy"]);

const DOUBLE_CONSONANT_RE = /([b-df-hjkm-qs-xz])\1/gi;

const S_LIQUIDA_INICIAL_RE = /^s([tpdcnm])/i;

/**
 * Núcleo histórico (entradas ya probadas en producción). No sobrescribir en merge.
 * Clave sin tildes, minúsculas.
 */
const DICCIONARIO_EXCEPCIONES_BASE: Record<string, string> = {
  michael: "maicol",
  maicol: "maicol",
  william: "wiliam",
  williams: "wiliams",
  henry: "jenri",
  harold: "jarol",
  harol: "jarol",
  richard: "ríchard",
  elizabeth: "elisabet",
  edward: "éduar",
  edwar: "éduar",
  stephanie: "estefani",
  stephany: "estefani",
  stefany: "estefani",
  estefany: "estefani",
  lizeth: "liset",
  liseth: "liset",
  lizet: "liset",
  maria: "maría",
  jose: "josé",
  andres: "andrés",
  angel: "ángel",
  oscar: "óscar",
  hector: "héctor",
  victor: "víctor",
  cesar: "césar",
  nestor: "néstor",
  ruben: "rubén",
  ivan: "iván",
  fabian: "fabián",
  julian: "julián",
  sebastian: "sebastián",
  adrian: "adrián",
  german: "germán",
  hernan: "hernán",
  ramon: "ramón",
  simon: "simón",
  martin: "martín",
  agustin: "agustín",
  joaquin: "joaquín",
  efrain: "efraín",
  jesus: "jesús",
  raul: "raúl",
  saul: "saúl",
  nohemi: "noemí",
  rocio: "rocío",
  lucia: "lucía",
  sofia: "sofía",
  monica: "mónica",
  veronica: "verónica",
  belen: "belén",
  ines: "inés",
  alvaro: "álvaro",
  rendon: "rendón",
  hernandez: "hernández",
  rodriguez: "rodríguez",
  martinez: "martínez",
  gomez: "gómez",
  garcia: "garcía",
  lopez: "lópez",
  gonzalez: "gonzález",
  perez: "pérez",
  sanchez: "sánchez",
  ramirez: "ramírez",
  diaz: "díaz",
  vasquez: "vásquez",
  velasquez: "velásquez",
  jimenez: "jiménez",
  alvarez: "álvarez",
  gutierrez: "gutiérrez",
  suarez: "suárez",
  nunez: "núñez",
  munoz: "muñoz",
  castano: "castaño",
  patino: "patiño",
  londono: "londoño",
  mejia: "mejía",
  echavarria: "echavarría",
  echeverria: "echavarría",
  velez: "vélez",
  marin: "marín",
  bermudez: "bermúdez",
  benitez: "benítez",
  cortes: "cortés",
  mendez: "méndez",
  guzman: "guzmán",
  cardenas: "cárdenas",
  calderon: "calderón",
  leon: "león",
  rincon: "rincón",
  chacon: "chacón",
  garzon: "garzón",
  pinzon: "pinzón",
  alzate: "alzate",
  sepulveda: "sepúlveda",
  aristizabal: "aristizábal",
  pelaez: "peláez",
  narvaez: "narváez",
  bohorquez: "bohórquez",
  marquez: "márquez",
  dominguez: "domínguez",
  enriquez: "enríquez",
  pena: "peña",
  acuna: "acuña",
  ordonez: "ordóñez",
  ibanez: "ibáñez",
  yanes: "yáñez",
  cordoba: "córdoba",
  renteria: "rentería",
  bolanos: "bolaños",
  castaneda: "castañeda",
  cuellar: "cuéllar",
  duran: "durán",
  florez: "flórez",
  lazaro: "lázaro",
  nino: "niño",
  pabon: "pabón",
  paez: "páez",
  quinones: "quiñones",
  quiroz: "quiroz",
  rios: "ríos",
  roldan: "roldán",
  santamaria: "santamaría",
  solis: "solís",
  tellez: "téllez",
  tobon: "tobón",
  umana: "umaña",
  valdes: "valdés",
  varon: "varón",
  zarate: "zárate",
  zuniga: "zúñiga",
  fernandez: "fernández",
  hincapie: "hincapié",
  betancur: "betancur",
  betancourt: "betancur",
};

function mergePhoneticLayers(
  base: Record<string, string>,
  layers: Record<string, string>[],
): { merged: Record<string, string>; skippedConflicts: string[] } {
  const merged = { ...base };
  const skippedConflicts: string[] = [];
  for (const layer of layers) {
    for (const [key, value] of Object.entries(layer)) {
      if (key in merged) {
        if (merged[key] !== value) skippedConflicts.push(key);
        continue;
      }
      merged[key] = value;
    }
  }
  return { merged, skippedConflicts };
}

const { merged: _MERGED_DICCIONARIO, skippedConflicts: DICCIONARIO_CONFLICTOS_PRESERVADOS } =
  mergePhoneticLayers(DICCIONARIO_EXCEPCIONES_BASE, [
    DICCIONARIO_AMPLIADO_APELLIDOS,
    DICCIONARIO_AMPLIADO_NOMBRES,
    DICCIONARIO_AMPLIADO_FONETICA_AUDIO,
  ]);

/**
 * Diccionario completo TTS (base + ampliación colombiana). Clave sin tildes, minúsculas.
 */
export const DICCIONARIO_EXCEPCIONES_FONETICO: Record<string, string> = _MERGED_DICCIONARIO;

/** Claves nuevas cuya variante ampliada se omitió porque la base ya tenía otra forma. */
export const DICCIONARIO_CONFLICTOS_OMITIDOS = DICCIONARIO_CONFLICTOS_PRESERVADOS;

export function estadisticasDiccionarioFonetico(): {
  base: number;
  ampliadoApellidos: number;
  ampliadoNombres: number;
  ampliadoFonetica: number;
  total: number;
  conflictosPreservados: string[];
} {
  return {
    base: Object.keys(DICCIONARIO_EXCEPCIONES_BASE).length,
    ampliadoApellidos: Object.keys(DICCIONARIO_AMPLIADO_APELLIDOS).length,
    ampliadoNombres: Object.keys(DICCIONARIO_AMPLIADO_NOMBRES).length,
    ampliadoFonetica: Object.keys(DICCIONARIO_AMPLIADO_FONETICA_AUDIO).length,
    total: Object.keys(DICCIONARIO_EXCEPCIONES_FONETICO).length,
    conflictosPreservados: [...DICCIONARIO_CONFLICTOS_OMITIDOS],
  };
}

/** @deprecated Usar `DICCIONARIO_EXCEPCIONES_FONETICO`. */
export const DICCIONARIO_NOMBRES_FONETICO = DICCIONARIO_EXCEPCIONES_FONETICO;

export function dictionaryKey(word: string): string {
  return word
    .toLocaleLowerCase("es-CO")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Tubería fonética universal (español colombiano / latino) para cualquier token propio.
 * No requiere estar listado en el diccionario de excepciones.
 */
export function applyUniversalSpanishPhonetics(word: string): string {
  const key = dictionaryKey(word);
  const exception = DICCIONARIO_EXCEPCIONES_FONETICO[key];
  if (exception) return exception;

  let w = word.toLocaleLowerCase("es-CO");

  w = w.replace(/ck/gi, "k");
  w = w.replace(/^anye/i, "ánye");
  w = w.replace(/^jh([aeiouáéíóú])/gi, "y$1");
  w = w.replace(/^sh([aeiouáéíóú])/gi, "y$1");
  w = w.replace(/ph/gi, "f");
  w = w.replace(/eth$/i, "et");
  w = w.replace(/th/gi, "t");
  // Seseo: ce/ci suaves sin romper secuencias españolas como «patricia» (i-c-i).
  w = w.replace(/^ce/gi, "se");
  w = w.replace(/([aeiou])ce/gi, "$1se");
  w = w.replace(/^ci/gi, "si");
  w = w.replace(/([bcdfghjklmnpqrstvwxyz])ci/gi, "$1si");
  w = w.replace(/lly$/i, "li");
  w = w.replace(/lli$/i, "li");
  if (!DIPSONG_Y_FINAL.has(w)) {
    w = w.replace(/([bcdfghjklmnpqrstvwxz])y$/i, "$1i");
  }
  if (S_LIQUIDA_INICIAL_RE.test(w)) {
    w = `e${w}`;
  }
  w = w.replace(DOUBLE_CONSONANT_RE, "$1");

  return w;
}

/** @deprecated Usar `applyUniversalSpanishPhonetics`. */
export function applyPhoneticRegexFallback(word: string): string {
  return applyUniversalSpanishPhonetics(word);
}

function transformTokenForTTS(rawToken: string, index: number): string {
  const stripped = rawToken.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/g, "");
  if (!stripped) return "";

  const key = dictionaryKey(stripped);
  if (index > 0 && PARTICULAS_NOMBRE.has(key)) return key;

  const fromException = DICCIONARIO_EXCEPCIONES_FONETICO[key];
  if (fromException) return fromException;

  return applyUniversalSpanishPhonetics(stripped);
}

/**
 * Nombre del paciente listo para TTS: minúsculas y fonética española algorítmica.
 * No modifica lo mostrado en pantalla — solo el texto hablado.
 */
export function normalizarNombrePacienteParaTTS(texto: string): string {
  const normalized = texto.trim().replace(/\s+/g, " ").toLocaleLowerCase("es-CO");
  if (!normalized) return "";

  return normalized
    .split(" ")
    .filter(Boolean)
    .map((word, index) => transformTokenForTTS(word, index))
    .filter(Boolean)
    .join(" ");
}