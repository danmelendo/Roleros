import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate } from "@tanstack/react-router";
import { ponerPlazo, ritmo, type RitmoHilo } from "../lib/api";
import { haceCuanto } from "../lib/formato";
import { sinFormato } from "../lib/discordmd";
import { useSesion } from "../lib/sesion";
import { quedan, vencido } from "../components/Espera";
import { TextoDiscord } from "../components/TextoDiscord";
import { SOLO_IMAGEN } from "../components/Imagenes";
import { useCanales } from "./Cronica";
import { campanaMaster } from "../lib/campana";

/* El ritmo de la partida (/master/ritmo): qué hilos esperan a quién y desde
   cuándo, el plazo para contestar y cómo anda cada jugador (cuándo entró, si
   tiene los avisos activados y sus órdenes permanentes). */

const PLAZOS = [12, 24, 36, 48, 72, 96, 168];
const plazoTexto = (h: number) => (h % 24 === 0 ? `${h / 24} ${h === 24 ? "día" : "días"}` : `${h} horas`);

function Plazo({ horas }: { horas: number }) {
  const qc = useQueryClient();
  const [valor, setValor] = useState(horas);
  const guardar = useMutation({ mutationFn: () => ponerPlazo(valor), onSuccess: () => qc.invalidateQueries({ queryKey: ["ritmo"] }) });
  const opciones = PLAZOS.includes(horas) ? PLAZOS : [...PLAZOS, horas].sort((a, b) => a - b);
  return (
    <section className="pagina">
      <h2>Plazo para contestar</h2>
      <div className="fila">
        <select className="campo" value={valor} onChange={(e) => setValor(Number(e.target.value))}>
          {opciones.map((h) => <option key={h} value={h}>{plazoTexto(h)}</option>)}
        </select>
        <button type="button" className="boton chico" disabled={valor === horas || guardar.isPending} onClick={() => guardar.mutate()}>
          {guardar.isPending ? "Guardando…" : "Guardar"}
        </button>
      </div>
      <p className="nota">
        A mitad de plazo, al jugador al que se espera le llega un aviso. Al vencer, te llega a ti: puedes seguir sin él, con sus órdenes permanentes, o tirar por él lo que tenga pendiente. Nada avanza solo.
      </p>
      {guardar.error && <p className="error">{guardar.error.message}</p>}
    </section>
  );
}

function TarjetaHilo({ h, canal, plazo, master }: { h: RitmoHilo; canal: string; plazo: number; master?: boolean }) {
  const texto = h.texto === SOLO_IMAGEN ? "📷 Imagen" : sinFormato(h.texto);
  return (
    <Link to="/master/cronica/$hiloId" params={{ hiloId: String(h.id) }} className="pagina ritmo-hilo">
      <span className="etiqueta">#{canal} · {h.autor}{h.privado ? " · privado" : ""}</span>
      <span className="ritmo-hilo-texto">{texto}</span>
      {master && h.espera.master ? (
        <span className="ritmo-quien">Te espera desde {haceCuanto(h.espera.master.desde)}</span>
      ) : (
        h.espera.pj.map((x) => (
          <span key={`${x.id}-${x.por}`} className={`ritmo-quien ${vencido(x.desde, plazo) ? "vencido" : ""}`}>
            <b>{x.nombre}</b> · {x.por === "tirada" ? "su tirada" : "que conteste"} · {haceCuanto(x.desde)}
            {vencido(x.desde, plazo) ? " · ⌛ plazo vencido" : ` · quedan ${quedan(x.desde, plazo)}`}
          </span>
        ))
      )}
    </Link>
  );
}

export function MasterRitmo() {
  const { sesion, esMaster, comprobando } = useSesion();
  const datos = useQuery({ queryKey: ["ritmo"], queryFn: ritmo, enabled: esMaster, refetchInterval: 60_000 });
  const { activos } = useCanales(campanaMaster());

  if (comprobando) return <main className="pantalla"><p className="tenue-claro">Comprobando…</p></main>;
  if (!sesion || !esMaster) return <Navigate to="/master" />;

  const volver = <Link to="/master" className="enlace-tenue">← Biombo</Link>;
  if (!datos.data) return <main className="pantalla">{volver}<p className="tenue-claro">{datos.error?.message ?? "Cargando…"}</p></main>;

  const { plazo_horas: plazo, hilos, jugadores } = datos.data;
  const canal = (id: number) => activos.find((c) => c.id === id)?.nombre ?? "?";
  const masAntigua = (h: RitmoHilo) => Math.min(...h.espera.pj.map((x) => Date.parse(x.desde)));
  const aJugadores = hilos.filter((h) => h.espera.pj.length > 0).sort((a, b) => masAntigua(a) - masAntigua(b));
  const llevados = aJugadores.filter((h) => h.master_dentro || h.espera.pj.some((x) => x.por === "tirada"));
  const charlas = aJugadores.filter((h) => !llevados.includes(h));
  const aTi = hilos.filter((h) => h.espera.master).sort((a, b) => Date.parse(a.espera.master!.desde) - Date.parse(b.espera.master!.desde));
  const esperando = (id: string) => aJugadores.filter((h) => h.espera.pj.some((x) => x.id === id)).length;

  return (
    <main className="pantalla">
      <header className="cabecera">
        {volver}
        <h1>Ritmo</h1>
        <p className="sub">A quién se espera, desde cuándo, y cómo anda cada jugador.</p>
      </header>

      <Plazo key={plazo} horas={plazo} />

      <h2 className="reglas-campo-titulo">Esperan a los jugadores <small>{llevados.length}</small></h2>
      {llevados.length ? llevados.map((h) => <TarjetaHilo key={h.id} h={h} canal={canal(h.canal_id)} plazo={plazo} />)
        : <p className="tenue-claro">Ningún hilo que lleves espera a nadie.</p>}

      {charlas.length > 0 && (
        <>
          <h2 className="reglas-campo-titulo">Conversaciones entre PJ <small>{charlas.length}</small></h2>
          <p className="tenue-claro">Aún no has entrado en ellas: al vencer no te avisa, pero al jugador sí le llega el recordatorio.</p>
          {charlas.map((h) => <TarjetaHilo key={h.id} h={h} canal={canal(h.canal_id)} plazo={plazo} />)}
        </>
      )}

      <h2 className="reglas-campo-titulo">Te esperan a ti <small>{aTi.length}</small></h2>
      {aTi.length ? aTi.map((h) => <TarjetaHilo key={h.id} h={h} canal={canal(h.canal_id)} plazo={plazo} master />)
        : <p className="tenue-claro">Nada pendiente.</p>}

      <h2 className="reglas-campo-titulo">Jugadores <small>{jugadores.length}</small></h2>
      <div className="lista">
        {jugadores.map((j) => (
          <section key={j.id} className="pagina ritmo-jugador">
            <div className="fila">
              <b className="jugador-nombre">{j.nombre}{j.jugador && j.jugador !== j.nombre ? <span className="tenue-inline"> · {j.jugador}</span> : null}</b>
              <span className={`sello ${j.avisos ? "resuelta" : "rechazada"}`}>{j.avisos ? "🔔 Avisos" : "🔕 Sin avisos"}</span>
            </div>
            <p className="jugador-meta">
              {j.visto_at ? `Entró ${haceCuanto(j.visto_at)}` : "No consta que haya entrado"}
              {" · "}
              {j.escrito_at ? `escribió ${haceCuanto(j.escrito_at)}` : "aún no ha escrito"}
              {esperando(j.id) > 0 && ` · le esperan en ${esperando(j.id)} ${esperando(j.id) === 1 ? "hilo" : "hilos"}`}
            </p>
            {!j.avisos && <p className="nota">No le llegan los avisos al móvil: tiene que activarlos en la Crónica (en iPhone, con la app instalada).</p>}
            {j.ordenes ? (
              <details className="espera-ordenes">
                <summary>Órdenes permanentes{j.ordenes_at ? ` · ${haceCuanto(j.ordenes_at)}` : ""}</summary>
                <TextoDiscord texto={j.ordenes} />
              </details>
            ) : (
              <p className="nota">Sin órdenes permanentes.</p>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
