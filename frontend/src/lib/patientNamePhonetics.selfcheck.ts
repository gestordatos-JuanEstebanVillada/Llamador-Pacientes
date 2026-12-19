/**
 * Verificación rápida del diccionario TTS.
 * Ejecutar: npx --yes tsx src/lib/patientNamePhonetics.selfcheck.ts
 */
import {
  estadisticasDiccionarioFonetico,
  normalizarNombrePacienteParaTTS,
} from "./patientNamePhonetics";

function assertIncludes(actual: string, fragment: string, label: string) {
  if (!actual.includes(fragment)) {
    throw new Error(`${label}: se esperaba incluir "${fragment}", obtuvo "${actual}"`);
  }
}

function assertEqual(actual: string, expected: string, label: string) {
  if (actual !== expected) {
    throw new Error(`${label}: esperado "${expected}", obtuvo "${actual}"`);
  }
}

function run() {
  const stats = estadisticasDiccionarioFonetico();
  console.log("Estadísticas diccionario:", stats);

  const t1 = normalizarNombrePacienteParaTTS("PULGARIN");
  assertIncludes(t1, "Pulgarín", "PULGARIN");

  const t2 = normalizarNombrePacienteParaTTS("EMMANUEL PULGARIN ARISTIZABAL");
  assertEqual(
    t2,
    "Emanuel Pulgarín aristizábal",
    "EMMANUEL PULGARIN ARISTIZABAL (aristizábal conserva forma base)",
  );

  const t3 = normalizarNombrePacienteParaTTS("PEÑA NUÑEZ ORDOÑEZ IBANEZ");
  assertEqual(t3, "peña núñez ordóñez ibáñez", "PEÑA NUÑEZ ORDOÑEZ IBANEZ (entradas base)");

  const t4 = normalizarNombrePacienteParaTTS("JOSE MARIA HERNANDEZ BURITICA");
  assertEqual(t4, "josé maría hernández Buriticá", "JOSE MARIA HERNANDEZ BURITICA");

  const t5 = normalizarNombrePacienteParaTTS("ORTIZ MUÑOZ RUIZ SALAZAR");
  assertEqual(t5, "ortiz muñoz ruiz salazar", "ORTIZ sin tildes falsas");

  const t6 = normalizarNombrePacienteParaTTS("JHON BRAYAN ECHEVERRY DREWS");
  assertEqual(t6, "Yon Bráyan Echeverri Drus", "fonética audio");

  console.log("OK — todas las comprobaciones pasaron.");
}

run();