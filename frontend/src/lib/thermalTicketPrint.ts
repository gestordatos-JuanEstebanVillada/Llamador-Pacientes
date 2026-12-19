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
  const prioridad = escapeHtml(payload.prioridadNombre?.trim() || "General");
  const solicitado = escapeHtml(payload.solicitadoTexto);

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Turno ${ficha}</title>
<style>
@page {
  size: 80mm auto;
  margin: 0;
}
@media print {
  html, body {
    width: 72mm;
    max-width: 72mm;
    margin: 0 auto;
  }
}
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  color: #000 !important;
  background: transparent !important;
}
html {
  background: #fff !important;
}
body {
  display: block;
  width: 72mm;
  max-width: 72mm;
  margin: 0 auto;
  padding: 4mm 2mm 3mm;
  font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
  background: #fff !important;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.ticket {
  text-align: center;
  width: 100%;
}
.fundacion {
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: break-word;
  word-break: normal;
  hyphens: none;
  padding: 0 1mm;
}
.sede {
  margin-top: 3px;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: break-word;
  word-break: normal;
}
.sala-line {
  margin-top: 2px;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.2;
  padding: 0 0.5mm;
}
.eps {
  margin-top: 4px;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: break-word;
  word-break: normal;
  padding: 0 1mm;
}
.ficha {
  margin-top: 4px;
  font-size: 34px;
  font-weight: 900;
  line-height: 1.05;
  letter-spacing: 0.5px;
}
.prioridad {
  margin: 1px 0 3px;
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.15;
  overflow-wrap: break-word;
  word-break: normal;
  padding: 0 1mm;
}
.solicitado {
  margin-top: 3px;
  font-size: 9px;
  font-weight: 600;
  line-height: 1.2;
}
.pie {
  margin-top: 5px;
  font-size: 8.5px;
  font-weight: 600;
  line-height: 1.2;
  overflow-wrap: break-word;
  word-break: normal;
  padding: 0 1mm;
}
</style>
</head>
<body>
<div class="ticket">
  <p class="fundacion">Fundación La Liga Ama Salvar Vidas</p>
  <p class="sede">${sede}</p>
  <p class="sala-line">Sala / Piso destino: ${sala}</p>
  <p class="eps">${eps}</p>
  <p class="ficha">${ficha}</p>
  <p class="prioridad">Prioridad: ${prioridad}</p>
  <p class="solicitado">Solicitado: ${solicitado}</p>
  <p class="pie">Esté atento al llamado en pantalla.</p>
</div>
</body>
</html>`;
}

/**
 * Imprime el ticket en un iframe oculto (rollo 80 mm, área útil ~72 mm, vertical).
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