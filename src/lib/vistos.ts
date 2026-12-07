import type { MiHilo } from "./api";

/* Qué hilos ha abierto el jugador en este móvil y hasta cuándo los ha leído
   (la hora, del servidor, de lo último que había al abrirlo). Con eso se sabe
   si en un hilo hay algo nuevo de otro: punto en la Crónica y «● Nuevo». */

const clave = (jugador: string) => `roleros:hilos-vistos:${jugador}`;

function leer(jugador: string): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(clave(jugador)) ?? "{}"); } catch { return {}; }
}

export function marcarHiloVisto(jugador: string, raiz: number, hasta: string) {
  try {
    const v = leer(jugador);
    if ((v[raiz] ?? "") >= hasta) return;
    v[raiz] = hasta;
    // Solo los 200 más recientes: no crece sin fin.
    const recortado = Object.fromEntries(Object.entries(v).sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(0, 200));
    localStorage.setItem(clave(jugador), JSON.stringify(recortado));
  } catch { /* sin almacenamiento */ }
}

/** Hasta cuándo había leído este móvil el hilo (o null si nunca lo abrió). */
export function vistoHasta(jugador: string, raiz: number): string | null {
  return leer(jugador)[raiz] ?? null;
}

/** ¿Hay en el hilo algo de otro que este móvil aún no ha visto? */
export function hiloNuevo(jugador: string, h: Pick<MiHilo, "id" | "novedad_at">): boolean {
  if (!h.novedad_at) return false;
  // Las fechas llegan con formatos distintos («…+00:00» y «…Z»): se comparan como instantes.
  const visto = leer(jugador)[h.id];
  return !visto || Date.parse(h.novedad_at) > Date.parse(visto);
}
