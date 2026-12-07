import { Link } from "@tanstack/react-router";
import type { Publicacion } from "../lib/api";
import { haceCuanto } from "../lib/formato";

/** Al pie de la publicación que abre un hilo: quién participa (uno o varios),
    cuántas respuestas lleva, la última, si te toca tirar, y el enlace al hilo. */
export function ResumenHilo({ p, yo, nombres, a }: {
  p: Publicacion;
  yo?: string;                          // el jugador que mira (para «te incumbe»)
  nombres?: (id: string) => string;     // el máster pone los nombres (la RPC del jugador ya los trae)
  a: { to: string; params: Record<string, string> };
}) {
  const gente = (p.participantes ?? []).map((x) => ({ id: x.id, nombre: nombres ? nombres(x.id) : x.nombre }));
  const varios = gente.length > 1;
  const meIncumbe = !!yo && gente.some((x) => x.id === yo);
  const n = p.respuestas ?? 0;
  return (
    <div className={`resumen-hilo ${p.me_toca ? "me-toca" : meIncumbe ? "me-incumbe" : ""}`}>
      {gente.length > 0 && (
        <span className={`participantes ${varios ? "grupo" : "solo"}`} title={varios ? "Hilo de grupo" : "Hilo individual"}>
          {varios ? "👥 En grupo" : "👤 Individual"} · {gente.map((x) => (x.id === yo ? "tú" : x.nombre)).join(", ")}
        </span>
      )}
      <span className="resumen-cuenta">
        {n === 0 ? "Sin respuestas" : `${n} ${n === 1 ? "respuesta" : "respuestas"} · la última ${haceCuanto(p.ultima_at ?? p.created_at)}`}
      </span>
      {p.me_toca && <span className="resumen-toca">🎲 Te toca tirar</span>}
      <Link to={a.to as never} params={a.params as never} className="boton chico abrir-hilo">
        {n === 0 ? "Abrir" : "Ver el hilo"} →
      </Link>
    </div>
  );
}
