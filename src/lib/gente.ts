import type { Conocido } from "./api";

/* «Quién es quién»: qué ha cambiado desde la última vez que el jugador miró la
   pestaña Gente (para su punto y el «● Nuevo»). Por móvil, en localStorage. */

export const claveVistaGente = (id: string) => `roleros:gente-vista:${id}`;

/** Lo último que ha cambiado para este jugador: un PNJ o la nota de otro. */
export const novedadGente = (jugadorId: string, cs: Conocido[]) =>
  cs.reduce((m, c) => [c.updated_at, ...c.notas.filter((n) => n.jugador_id !== jugadorId).map((n) => n.updated_at)]
    .reduce((x, t) => (Date.parse(t) > (Date.parse(x) || 0) ? t : x), m), "");

export function genteVista(jugadorId: string): string {
  try { return localStorage.getItem(claveVistaGente(jugadorId)) ?? ""; } catch { return ""; }
}

export function marcarGenteVista(jugadorId: string, hasta: string) {
  try { localStorage.setItem(claveVistaGente(jugadorId), hasta); } catch { /* sin almacenamiento */ }
}

/** ¿Hay algo que no ha visto? (Sin haber mirado nunca, solo si hay alguien.) */
export function gentePorVer(jugadorId: string, cs: Conocido[]): boolean {
  const n = novedadGente(jugadorId, cs);
  if (!n) return false;
  const visto = genteVista(jugadorId);
  return !visto || Date.parse(n) > Date.parse(visto);
}
