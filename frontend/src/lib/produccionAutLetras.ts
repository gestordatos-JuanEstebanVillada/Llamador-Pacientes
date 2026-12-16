/** Etiqueta visible de clave de catálogo (EPS o `prio:{id}`). */
export function displayLetraProduccionAut(letra: string): string {
  const m = /^prio:(\d+)$/.exec(letra);
  if (m) return `P${m[1]}`;
  return letra;
}