import { useEffect, useState, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import type { MiHilo, Publicacion } from "../lib/api";
import { nombreTipoPub } from "../lib/cronica";
import { sinFormato } from "../lib/discordmd";
import { haceCuanto } from "../lib/formato";
import { hiloNuevo } from "../lib/vistos";
import { SOLO_IMAGEN } from "./Imagenes";

/* Un hilo en una lista («Tus hilos», los de un canal, los archivados): una
   fila compacta con quién lo abrió, de qué va, cuándo se movió por última vez
   y qué te toca. Se ordenan por actividad (masReciente). */

/** Lo último que pasó en el hilo (la raíz o su última respuesta). */
export const ultimaActividad = (h: { created_at?: string; ultima_at?: string | null }) =>
  Math.max(Date.parse(h.ultima_at ?? "") || 0, Date.parse(h.created_at ?? "") || 0);
export const masReciente = <T extends { created_at?: string; ultima_at?: string | null }>(a: T, b: T) => ultimaActividad(b) - ultimaActividad(a);

type Datos = Pick<Publicacion, "id" | "autor" | "texto" | "estado"> & Partial<Pick<Publicacion, "color" | "tipo" | "created_at" | "ultima_at" | "participantes" | "respuestas" | "privado" | "me_toca">>;

/** Qué le toca al jugador en el hilo, o en qué está el hilo. */
function marca(h: Datos, mio: MiHilo | undefined, yo: string): { texto: string; clase: string } {
  if (h.me_toca || mio?.me_toca) return { texto: "🎲 Te toca tirar", clase: "toca" };
  if (mio && hiloNuevo(yo, mio)) return { texto: "● Nuevo", clase: "nuevo" };
  if (mio?.te_esperan_desde) return { texto: "⏳ Te esperan", clase: "nuevo" };
  switch (h.estado) {
    case "espera": return { texto: "Esperando tiradas", clase: "" };
    case "pendiente": return mio && !mio.master_dentro && mio.varios ? { texto: "Conversación", clase: "" } : { texto: "Espera al máster", clase: "" };
    case "resuelta": return { texto: "✓ Resuelto", clase: "cerrado" };
    case "rechazada": return { texto: "✗ No salió", clase: "cerrado" };
    case "vista": return { texto: "Cerrado", clase: "cerrado" };
    default: return { texto: "Conversación", clase: "" };
  }
}

export function FilaHilo({ h, yo, mio, canal }: { h: Datos; yo: string; mio?: MiHilo; canal?: string }) {
  const m = marca(h, mio, yo);
  const gente = h.participantes ?? [];
  const n = h.respuestas;
  const texto = h.texto === SOLO_IMAGEN ? "📷 Imagen" : sinFormato(h.texto);
  const cuando = ultimaActividad({ created_at: h.created_at ?? mio?.ultima_at, ultima_at: h.ultima_at ?? mio?.ultima_at });
  return (
    <Link to="/j/$jugadorId/cronica/$hiloId" params={{ jugadorId: yo, hiloId: String(h.id) }} className={`hilo-fila ${m.clase}`}>
      <span className="hilo-fila-cabeza">
        <span className="hilo-fila-quien">
          {canal && <span className="hilo-fila-canal">#{canal} · </span>}
          <b style={h.color ? { color: h.color } : undefined}>{h.autor}</b>
          {h.tipo && h.tipo !== "charla" && <span className="tenue-inline"> · {nombreTipoPub(h.tipo)}</span>}
          {h.privado && <span className="tenue-inline"> · 🔒</span>}
        </span>
        {cuando > 0 && <span className="hilo-fila-cuando">{haceCuanto(new Date(cuando).toISOString())}</span>}
      </span>
      <span className="hilo-fila-texto">{texto}</span>
      <span className="hilo-fila-pie">
        <span className="hilo-fila-gente">
          {gente.length > 0 && <>{gente.length > 1 ? "👥" : "👤"} {gente.map((x) => (x.id === yo ? "tú" : x.nombre)).join(", ")}</>}
          {n !== undefined && <>{gente.length > 0 ? " · " : ""}{n === 0 ? "sin respuestas" : `${n} ${n === 1 ? "respuesta" : "respuestas"}`}</>}
        </span>
        <span className={`hilo-fila-marca ${m.clase}`}>{m.texto}</span>
      </span>
    </Link>
  );
}

/** Botón flotante «Saltar al más reciente»: sale mientras lo último del hilo
    (y la caja de responder) quedan por debajo de la pantalla. */
export function SaltarAlFinal({ fin, ultima }: { fin: RefObject<HTMLElement | null>; ultima: () => HTMLElement | null }) {
  const [ver, setVer] = useState(false);
  useEffect(() => {
    const el = fin.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVer(!e.isIntersecting && e.boundingClientRect.top > window.innerHeight));
    io.observe(el);
    return () => io.disconnect();
  });
  if (!ver) return null;
  return (
    <button type="button" className="saltar-final" onClick={() => (ultima() ?? fin.current)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
      ↓ Saltar al más reciente
    </button>
  );
}
