import { formatDigiturnoDateTimeBogota } from "./dateBogota";

export type ThermalTicketPayload = {
  sedeNombre: string;
  salaNombre: string;
  epsNombre: string;
  prioridadNombre: string;
  fichaCodigo: string;
  /** Texto listo: `YYYY-MM-DD HH:mm` en Bogotá */
  solicitadoTexto: string;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isPrioridadGeneral(nombre: string | undefined | null): boolean {
  return (nombre ?? "").trim().toLowerCase() === "general";
}

export function buildThermalTicketPayload(input: {
  sedeNombre: string;
  salaNombre: string;
  epsNombre: string;
  prioridadNombre: string;
  fichaCodigo: string;
  fechaRecepcionIso: string;
}): ThermalTicketPayload {
  const fechaIso = input.fechaRecepcionIso?.trim() || new Date().toISOString();
  let solicitadoTexto = "";
  try {
    solicitadoTexto = formatDigiturnoDateTimeBogota(fechaIso);
  } catch {
    solicitadoTexto = fechaIso.slice(0, 16).replace("T", " ");
  }
  return {
    sedeNombre: input.sedeNombre?.trim() || "—",
    salaNombre: input.salaNombre?.trim() || "—",
    epsNombre: input.epsNombre?.trim() || "—",
    prioridadNombre: input.prioridadNombre?.trim() || "General",
    fichaCodigo: input.fichaCodigo?.trim() || "—",
    solicitadoTexto,
  };
}

function buildThermalTicketDocument(payload: ThermalTicketPayload): string {
  const sede = escapeHtml(payload.sedeNombre);
  const sala = escapeHtml(payload.salaNombre);
  const eps = escapeHtml(payload.epsNombre);
  const ficha = escapeHtml(payload.fichaCodigo);
  const solicitado = escapeHtml(payload.solicitadoTexto);
  const prioridad = escapeHtml(payload.prioridadNombre);
  const prioLong = (payload.prioridadNombre ?? "").length > 28;
  const prioridadBlock = isPrioridadGeneral(payload.prioridadNombre ?? "")
    ? ""
    : `<p class="prio-tag${prioLong ? " prio-tag-long" : ""}">Prioridad: ${prioridad}</p>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Turno ${ficha}</title>
<style>
@page {
  size: 72mm auto;
  margin: 0mm;
}
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  color: #000000 !important;
}
body {
  width: 68mm;
  max-width: 68mm;
  margin: 0 auto;
  padding: 2mm 1.5mm 8mm 1.5mm;
  font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
  background: #ffffff !important;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.ticket { text-align: center; }
.title {
  font-size: 15px;
  font-weight: 800;
  line-height: 1.2;
}
.subtitle {
  margin-top: 2px;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.25;
}
.hr-solid {
  border: none;
  border-top: 1px solid #000000;
  margin: 6px 0;
}
.hr-dashed {
  border: none;
  border-top: 1px dashed #000000;
  margin: 6px 0;
}
.sede {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
  word-wrap: break-word;
  overflow-wrap: break-word;
}
.sala {
  margin-top: 3px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  word-wrap: break-word;
  overflow-wrap: break-word;
}
.lbl-eps {
  margin-top: 4px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  text-transform: uppercase;
}
.eps {
  margin-top: 3px;
  font-size: 14px;
  font-weight: 800;
  line-height: 1.25;
}
.prio-tag {
  display: inline-block;
  margin-top: 6px;
  border: 1.5px solid #000000;
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 700;
  max-width: 100%;
  line-height: 1.25;
  word-wrap: break-word;
  overflow-wrap: break-word;
}
.prio-tag-long {
  font-size: 8.5px;
  padding: 2px 5px;
}
.lbl-turno {
  margin-top: 10px;
  font-size: 11px;
  font-weight: 700;
}
.ficha {
  margin-top: 4px;
  font-size: 52px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: 1px;
}
.solicitado {
  margin-top: 8px;
  font-size: 11px;
  font-weight: 600;
}
.aviso {
  margin: 8px 0;
  border: 2px solid #000000;
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 12px;
  font-weight: 800;
  line-height: 1.25;
}
.pie-1 {
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.35;
}
.pie-2 {
  margin-top: 3px;
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.35;
}
</style>
</head>
<body>
<div class="ticket">
  <p class="title">Fundación La Liga</p>
  <p class="subtitle">Ama Salvar Vidas</p>
  <hr class="hr-solid" />
  <p class="sede">${sede}</p>
  <p class="lbl-eps" style="margin-top:4px;text-transform:none;letter-spacing:0;">Sala / Piso destino</p>
  <p class="sala">${sala}</p>
  <hr class="hr-dashed" />
  <p class="lbl-eps">Servicio / Entidad</p>
  <p class="eps">${eps}</p>
  ${prioridadBlock}
  <p class="lbl-turno">SU TURNO</p>
  <p class="ficha">${ficha}</p>
  <p class="solicitado">Solicitado: ${solicitado}</p>
  <div class="aviso">No se retire de la sala, puede perder su turno</div>
  <p class="pie-1">Esté atento al llamado en pantalla</p>
  <p class="pie-2">Gracias por confiar en nosotros • Cuidamos tu vida</p>
</div>
</body>
</html>`;
}

/**
 * Imprime el ticket en un iframe oculto (EPSON TM-T20III / SAT 37TUSE, 72.1 mm útil).
 */
export function printThermalTicket(payload: ThermalTicketPayload): void {
  const html = buildThermalTicketDocument(payload);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("title", "Impresión ticket térmico");
  iframe.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;";
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument ?? win?.document;
  if (!doc || !win) {
    document.body.removeChild(iframe);
    return;
  }

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 800);
  };

  const doPrint = () => {
    try {
      win.focus();
      win.print();
    } finally {
      cleanup();
    }
  };

  doc.open();
  doc.write(html);
  doc.close();

  if (doc.readyState === "complete") {
    window.setTimeout(doPrint, 50);
  } else {
    iframe.onload = () => window.setTimeout(doPrint, 50);
  }
}