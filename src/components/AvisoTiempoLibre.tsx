import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { miTiempoLibre } from "../lib/api";
import { nubeConfigurada } from "../lib/supabase";

/** «🕯️ Entre misiones: te quedan 2 semanas por repartir»: mientras el máster
    tenga abierto un tiempo libre, encima de todas las pestañas. */
export function AvisoTiempoLibre({ jugadorId }: { jugadorId: string }) {
  const { pathname } = useLocation();
  const datos = useQuery({ queryKey: ["tiempo-libre", jugadorId], queryFn: () => miTiempoLibre(jugadorId), enabled: nubeConfigurada, refetchInterval: 120_000 });
  const t = datos.data;
  if (!t?.periodo?.abierto || pathname.endsWith("/tiempo")) return null;
  const libres = t.periodo.semanas - t.semanas.length;
  const devueltas = t.semanas.filter((s) => s.estado === "devuelta").length;
  const resueltas = t.semanas.filter((s) => s.estado === "resuelta").length;
  const texto = devueltas
    ? `el máster te devuelve ${devueltas === 1 ? "una semana" : `${devueltas} semanas`}`
    : libres > 0
      ? `te ${libres === 1 ? "queda 1 semana" : `quedan ${libres} semanas`} por repartir`
      : resueltas === t.periodo.semanas
        ? "ya está todo resuelto"
        : resueltas
          ? `${resueltas} de ${t.periodo.semanas} semanas resueltas`
          : "el máster está con tus semanas";
  return (
    <Link to="/j/$jugadorId/tiempo" params={{ jugadorId }} className={`pagina invitacion-lectura aviso-tiempo ${libres > 0 || devueltas ? "" : "calmado"}`}>
      <span aria-hidden="true">🕯️</span>
      <span><b>{t.periodo.titulo}</b>: {texto}</span>
      <span className="boton chico">{libres > 0 || devueltas ? "Repartir" : "Ver"}</span>
    </Link>
  );
}
