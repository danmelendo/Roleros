import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  conocidosMaster,
  imagenesPorAprobar,
  listarCanales,
  publicacionesPendientes,
  ritmo,
  tiempoLibreMaster,
  votacionesAbiertas,
} from "../lib/api";
import { quedan } from "../components/Votacion";
import { vencido } from "../components/Espera";
import { Avisos } from "../components/Avisos";

/* La parte del biombo de las campañas que juegan también por escrito. Va
   aparte (se carga en diferido) para que el móvil de los jugadores no la baje.
   Pendientes: lo que espera al máster, arriba. Baldosas: lo demás, abajo. */

/** Los datos de la portada, de la campaña del biombo (react-query no los repite). */
function useEscrito(campana: string) {
  const canales = useQuery({ queryKey: ["canales", campana], queryFn: () => listarCanales(campana) });
  const ids = (canales.data ?? []).map((c) => c.id);
  const pendientes = useQuery({
    queryKey: ["pendientes-cronica", ids],
    queryFn: () => publicacionesPendientes(ids),
    enabled: canales.isSuccess,
    refetchInterval: 60_000,
  });
  const imagenes = useQuery({ queryKey: ["imagenes-por-aprobar"], queryFn: imagenesPorAprobar, refetchInterval: 60_000 });
  const ritmoQ = useQuery({ queryKey: ["ritmo", campana], queryFn: ritmo, refetchInterval: 120_000 });
  const tiempoQ = useQuery({ queryKey: ["tiempo-master", campana], queryFn: tiempoLibreMaster, refetchInterval: 120_000 });
  const genteQ = useQuery({ queryKey: ["conocidos-master", campana], queryFn: conocidosMaster, refetchInterval: 300_000 });
  const votQ = useQuery({ queryKey: ["votaciones-abiertas", campana], queryFn: votacionesAbiertas, refetchInterval: 120_000 });

  // Lo que espera una tirada no le toca al máster.
  const teToca = (pendientes.data ?? []).filter((p) => p.estado === "pendiente");
  const nImagenes = (imagenes.data ?? []).filter((i) => ids.includes(i.canal_id)).length;
  const publicas = teToca.filter((p) => !p.privado).length;
  // Privadas, por quién las abrió (el autor).
  const privadas = Object.entries(teToca.filter((p) => p.privado).reduce<Record<string, number>>((acc, p) => {
    acc[p.autor] = (acc[p.autor] ?? 0) + 1;
    return acc;
  }, {}));

  const rd = ritmoQ.data;
  const esperas = (rd?.hilos ?? []).flatMap((h) => h.espera.pj.filter(() => h.master_dentro || h.espera.pj.some((x) => x.por === "tirada")));
  const nVencidos = esperas.filter((x) => vencido(x.desde, rd!.plazo_horas)).length;
  const sinAvisos = (rd?.jugadores ?? []).filter((j) => !j.avisos).map((j) => j.nombre);
  const metaRitmo = [
    esperas.length ? `${esperas.length} ${esperas.length === 1 ? "espera" : "esperas"} a jugadores` : "Nadie se ha quedado atrás",
    nVencidos ? `⌛ ${nVencidos} con el plazo vencido` : "",
    sinAvisos.length ? `🔕 sin avisos: ${sinAvisos.join(", ")}` : "",
  ].filter(Boolean).join(" · ");

  const tl = tiempoQ.data;
  const tlPendientes = tl?.semanas.filter((s) => s.estado === "pendiente").length ?? 0;
  const tlSinRepartir = tl?.periodo ? tl.jugadores.reduce((t, j) => t + tl.periodo!.semanas - tl.semanas.filter((s) => s.jugador_id === j.id).length, 0) : 0;

  const nConocidos = genteQ.data?.conocidos.length ?? 0;
  const notasRecientes = (genteQ.data?.conocidos ?? []).reduce((t, c) => t + c.notas.filter((n) => Date.now() - Date.parse(n.updated_at) < 7 * 86_400_000).length, 0);

  return {
    nPend: teToca.length + nImagenes, publicas, privadas, nImagenes,
    nVencidos, metaRitmo, tl, tlPendientes, tlSinRepartir, nConocidos, notasRecientes,
    votaciones: votQ.data ?? [],
  };
}

/** Arriba del biombo: la crónica siempre; el ritmo, el tiempo libre y las votaciones, si piden algo. */
export function Pendientes({ campana }: { campana: string }) {
  const e = useEscrito(campana);
  return (
    <>
      <Avisos master />
      <Link to="/master/cronica" className={`pagina contador ${e.nPend ? "hay" : ""}`}>
        <span className="contador-num">{e.nPend}</span>
        <span>
          <span className="jugador-nombre">Crónica</span>
          <span className="jugador-meta">
            {e.nPend === 0
              ? "Nada por resolver"
              : [
                  e.publicas ? `Públicas: ${e.publicas}` : "",
                  e.privadas.length ? `Privadas: ${e.privadas.map(([q, n]) => `${q} ${n}`).join(", ")}` : "",
                  e.nImagenes ? `📷 ${e.nImagenes} ${e.nImagenes === 1 ? "imagen" : "imágenes"} por aprobar` : "",
                ].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>

      {e.nVencidos > 0 && (
        <Link to="/master/ritmo" className="pagina contador hay">
          <span className="contador-num">{e.nVencidos}</span>
          <span>
            <span className="jugador-nombre">Ritmo</span>
            <span className="jugador-meta">{e.metaRitmo}</span>
          </span>
        </Link>
      )}

      {e.tl?.periodo && (
        <Link to="/master/tiempo" className={`pagina contador ${e.tlPendientes ? "hay" : ""}`}>
          <span className="contador-num">{e.tlPendientes || "🕯️"}</span>
          <span>
            <span className="jugador-nombre">Tiempo libre</span>
            <span className="jugador-meta">
              {[e.tl.periodo.titulo, e.tlPendientes ? `${e.tlPendientes} ${e.tlPendientes === 1 ? "semana" : "semanas"} por aprobar` : "nada por aprobar", e.tlSinRepartir ? `${e.tlSinRepartir} sin repartir` : ""].filter(Boolean).join(" · ")}
            </span>
          </span>
        </Link>
      )}

      {e.votaciones.map((v) => {
        const vencida = Date.parse(v.cierra_at) <= Date.now();
        return (
          <Link key={v.id} to="/master/cronica/$hiloId" params={{ hiloId: String(v.raiz_id) }} className={`pagina contador ${vencida || v.votos === v.votantes ? "hay" : ""}`}>
            <span className="contador-num">{v.votos}/{v.votantes}</span>
            <span>
              <span className="jugador-nombre">🗳️ {v.pregunta}</span>
              <span className="jugador-meta">{vencida ? "Plazo cumplido: ciérrala" : v.votos === v.votantes ? `Han votado todos · ${quedan(v.cierra_at)}` : `Votación · ${quedan(v.cierra_at)}`}</span>
            </span>
          </Link>
        );
      })}
    </>
  );
}

type Destino = "/master/ritmo" | "/master/tiempo" | "/master/gente" | "/master/reglas" | "/master/combate";
export function Baldosa({ to, icono, nombre, meta }: { to: Destino; icono: string; nombre: string; meta: string }) {
  return (
    <Link to={to} className="pagina baldosa">
      <span className="baldosa-cabeza"><span aria-hidden="true">{icono}</span> {nombre}</span>
      <span className="jugador-meta">{meta}</span>
    </Link>
  );
}

/** Abajo, en baldosas: se entra cuando hace falta. */
export function Baldosas({ campana }: { campana: string }) {
  const e = useEscrito(campana);
  return (
    <>
      {e.nVencidos === 0 && <Baldosa to="/master/ritmo" icono="⏳" nombre="Ritmo" meta={e.metaRitmo} />}
      {!e.tl?.periodo && <Baldosa to="/master/tiempo" icono="🕯️" nombre="Tiempo libre" meta="Entre sesiones" />}
      <Baldosa to="/master/gente" icono="👥" nombre="Quién es quién"
        meta={[e.nConocidos ? `${e.nConocidos} ${e.nConocidos === 1 ? "personaje" : "personajes"}` : "Los PNJ del grupo", e.notasRecientes ? `${e.notasRecientes} ${e.notasRecientes === 1 ? "nota nueva" : "notas nuevas"}` : ""].filter(Boolean).join(" · ")} />
      <Baldosa to="/master/reglas" icono="⚖" nombre="Reglas" meta="Lo que leen los jugadores" />
    </>
  );
}
