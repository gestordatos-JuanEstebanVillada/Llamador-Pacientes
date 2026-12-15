export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function normalizeSearchField(value: unknown): string {
  return normalizeSearchText(String(value ?? "").trim().replace(/\s+/g, " "));
}

/** Coincidencia tolerante para filas de trazabilidad (ficha, nombre, cédula, médico, sede). */
export function trazabilidadPacienteMatchesSearch(
  row: Record<string, unknown>,
  rawQuery: string,
): boolean {
  const term = normalizeSearchField(rawQuery);
  if (!term) return true;

  const compactTerm = term.replace(/\s/g, "");
  const fields = [
    row.ficha,
    row.codigo_turno,
    row.numero_ficha,
    row.paciente_nombre,
    row.nombre_paciente,
    row.paciente,
    row.cedula,
    row.documento,
    row.medico_nombre,
    row.medico,
    row.sede_nombre,
    row.sala_nombre,
  ];

  for (const f of fields) {
    const n = normalizeSearchField(f);
    if (n.includes(term)) return true;
    if (compactTerm) {
      const compact = normalizeSearchField(String(f ?? "").replace(/\s/g, ""));
      if (compact.includes(compactTerm)) return true;
    }
  }

  if (term.includes("sin nombre") && !String(row.paciente_nombre ?? "").trim()) {
    return true;
  }
  return false;
}