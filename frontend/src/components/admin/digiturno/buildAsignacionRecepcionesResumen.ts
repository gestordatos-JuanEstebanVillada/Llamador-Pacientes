import type {
  DigiturnoAsignacionRecepcionesResumen,
  DigiturnoLetraMini,
  DigiturnoRecepcionPuesto,
  Sala,
  Sede,
} from "../../../types";

function unionLetrasSala(puestos: DigiturnoRecepcionPuesto[]): DigiturnoLetraMini[] {
  const seen = new Map<number, DigiturnoLetraMini>();
  for (const p of puestos) {
    for (const l of p.letras_asignadas ?? []) {
      seen.set(l.id, l);
    }
  }
  return [...seen.values()].sort((a, b) => a.letra.localeCompare(b.letra, "es"));
}

export function buildAsignacionRecepcionesResumen(
  sedes: Sede[],
  salas: Sala[],
  puestos: DigiturnoRecepcionPuesto[],
  totalLetrasActivas: number,
  sedeIdFilter: number | "",
): DigiturnoAsignacionRecepcionesResumen {
  const sedesScope = sedes
    .filter((s) => s.activo && (sedeIdFilter === "" || s.id === sedeIdFilter))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  const sedeIds = new Set(sedesScope.map((s) => s.id));
  const salasScope = salas
    .filter((s) => s.activo && sedeIds.has(s.sede_id))
    .sort((a, b) => {
      if (a.sede_id !== b.sede_id) return a.sede_id - b.sede_id;
      return a.nombre.localeCompare(b.nombre);
    });

  const porSala = new Map<number, DigiturnoRecepcionPuesto[]>();
  for (const p of puestos.filter((x) => x.activo)) {
    const list = porSala.get(p.sala_id) ?? [];
    list.push(p);
    porSala.set(p.sala_id, list);
  }

  let salasConLetras = 0;
  for (const sala of salasScope) {
    const letras = unionLetrasSala(porSala.get(sala.id) ?? []);
    if (letras.length > 0) salasConLetras += 1;
  }

  const salasBySede = new Map<number, Sala[]>();
  for (const sala of salasScope) {
    const list = salasBySede.get(sala.sede_id) ?? [];
    list.push(sala);
    salasBySede.set(sala.sede_id, list);
  }

  const sedesOut = sedesScope.map((sede) => {
    const salasDeSede = salasBySede.get(sede.id) ?? [];
    const salasOut = salasDeSede.map((sala) => {
      const letras = unionLetrasSala(porSala.get(sala.id) ?? []);
      return {
        sala_id: sala.id,
        sala_nombre: sala.nombre,
        letras,
        tiene_letras: letras.length > 0,
      };
    });
    return {
      sede_id: sede.id,
      sede_nombre: sede.nombre,
      salas: salasOut,
    };
  });

  return {
    totales: {
      total_sedes: sedesScope.length,
      total_salas: salasScope.length,
      salas_con_letras: salasConLetras,
      salas_sin_letras: salasScope.length - salasConLetras,
      total_letras_activas: totalLetrasActivas,
    },
    sedes: sedesOut,
  };
}