import { useSyncExternalStore } from "react";

/* Campaña elegida, por móvil, en localStorage. La portada pregunta primero
   por la campaña y luego por el jugador. El biombo recuerda la suya aparte,
   para que el móvil del máster pueda ser también el de un jugador. */
const CLAVE = "roleros:campana";
const CLAVE_BIOMBO = "roleros:campana-biombo";

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function escribir(clave: string, id: string | null) {
  try {
    if (id) localStorage.setItem(clave, id);
    else localStorage.removeItem(clave);
  } catch {
    /* modo privado: se elige cada vez */
  }
  oyentes.forEach((f) => f());
}

/* Para que lo que depende de la campaña elegida (el tema) se entere al cambiarla. */
const oyentes = new Set<() => void>();
function oir(f: () => void) {
  oyentes.add(f);
  return () => { oyentes.delete(f); };
}
/** Las dos campañas guardadas (la de la portada y la del biombo), y se repinta al cambiarlas. */
export function useCampanasGuardadas() {
  const s = useSyncExternalStore(oir, () => `${leer(CLAVE) ?? ""}|${leer(CLAVE_BIOMBO) ?? ""}`);
  const [portada, biombo] = s.split("|");
  return { portada: portada || null, biombo: biombo || null };
}

export const campanaGuardada = () => leer(CLAVE);
export const guardarCampana = (id: string | null) => escribir(CLAVE, id);
export const campanaBiombo = () => leer(CLAVE_BIOMBO);
export const guardarCampanaBiombo = (id: string | null) => escribir(CLAVE_BIOMBO, id);

/** La campaña del biombo, para las vistas del máster (crónica, ritmo, tiempo libre…).
    Al cambiarla en el biombo se recargan sus datos. */
export const campanaMaster = () => campanaBiombo() ?? "";
