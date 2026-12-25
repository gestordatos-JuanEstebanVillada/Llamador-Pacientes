import type { PacienteDigiturnoConsulta } from "../../types";

export function formatoSexo(sexo: string | null | undefined): string {
  const s = (sexo ?? "").trim().toUpperCase();
  if (s === "F") return "Femenino";
  if (s === "M") return "Masculino";
  if (!s) return "—";
  return sexo!.trim();
}

function formatoFechaNacimiento(iso: string | null | undefined): string | null {
  const raw = (iso ?? "").trim();
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return null;
  const [, y, mo, d] = m;
  return `${d}/${mo}/${y}`;
}

export function etiquetaNacimientoEdad(
  fechaNacimiento: string | null | undefined,
  edad: number | null | undefined,
): string {
  const fecha = formatoFechaNacimiento(fechaNacimiento);
  if (!fecha) return "Fecha de nacimiento: No registrada";
  const edadOk =
    typeof edad === "number" && Number.isFinite(edad) && edad >= 0 ? edad : null;
  if (edadOk === null) return `Fecha de nacimiento: ${fecha}`;
  return `Fecha de nacimiento: ${fecha} y Edad: ${edadOk} años`;
}

export function etiquetaEstadoCita(estado: string | null | undefined): string {
  const e = (estado ?? "").trim().toUpperCase();
  if (e === "P") return "Programada";
  if (e === "T") return "Confirmada";
  return estado?.trim() || "—";
}

/** Panel de datos CNCIT (mismo diseño que recepción), sin modal. */
export function PacienteConsultaCncitPanel({
  data,
  showTopDivider = true,
}: {
  data: PacienteDigiturnoConsulta;
  showTopDivider?: boolean;
}) {
  const nombre = (data.paciente_nombre ?? data.nombre_completo ?? "").trim() || "—";
  const tipoDoc = (data.tipo_documento ?? "CC").trim();
  const epsLabel = (data.eps ?? "").trim() || "No registrada";

  return (
    <div
      className={`space-y-4 ${showTopDivider ? "border-t border-slate-100 pt-4" : ""}`}
    >
      <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Datos del paciente</p>
        <p className="mt-2 text-lg font-semibold text-slate-900">{nombre}</p>
        <p className="mt-1 text-slate-700">
          <span className="font-medium">{tipoDoc}</span>{" "}
          <span className="font-mono">{data.cedula}</span>
        </p>
        <p className="mt-1 text-slate-600">Sexo: {formatoSexo(data.sexo)}</p>
        <p className="mt-1 text-slate-600">
          {etiquetaNacimientoEdad(data.fecha_nacimiento, data.edad)}
        </p>
        <p className="mt-1 break-words text-slate-600">
          <span className="font-medium text-slate-700">EPS:</span> {epsLabel}
        </p>
      </div>
      {data.citas.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Citas programadas hoy
          </p>
          <ul className="max-h-56 space-y-3 overflow-y-auto">
            {data.citas.map((c, i) => (
              <li
                key={`${c.hora}-${c.medico ?? ""}-${i}`}
                className="rounded-xl border border-rose-100 bg-rose-50/40 px-4 py-3 text-sm"
              >
                <span className="inline-flex rounded-full bg-[#E11D48] px-3 py-1 text-sm font-bold text-white">
                  Hora de cita: {c.hora || "—"}
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
                    {etiquetaEstadoCita(c.estado)}
                  </span>
                  {(c.especialidad_nombre || c.especialidad) && (
                    <span className="max-w-full break-words rounded-md bg-white px-2 py-0.5 text-xs text-slate-600 ring-1 ring-slate-200">
                      {c.especialidad_nombre?.trim() || `Esp. ${c.especialidad}`}
                    </span>
                  )}
                  {(c.medico_nombre || c.medico) && (
                    <span className="max-w-full break-words rounded-md bg-white px-2 py-0.5 text-xs text-slate-600 ring-1 ring-slate-200">
                      {c.medico_nombre?.trim() || `Médico ${c.medico}`}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-700">
                  <span className="font-medium text-slate-800">Sede:</span>{" "}
                  {c.sede_nombre?.trim() || "No registrada"}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}