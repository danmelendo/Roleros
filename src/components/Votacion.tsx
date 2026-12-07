import { createContext, useContext, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import {
  cambiarPlazoVotacion, cerrarVotacion, listaY, misVotaciones, nombrePj, votacionesHilo, votacionesHiloMaster, votar,
  type Jugador, type NuevaVotacion, type Votacion,
} from "../lib/api";
import { nubeConfigurada } from "../lib/supabase";
import { CampoTexto } from "./TextoDiscord";

/* Votaciones con plazo: lo que decide el grupo entero. Cuelgan de una
   narración del máster; la tarjeta de esa publicación enseña la introducción
   y, debajo, la votación (VotacionesCtx). El texto con las opciones es el
   que sale a Discord. */

/** Para la tarjeta: si la publicación lleva votación, su introducción y lo que va debajo. */
export type VerVotacion = (publicacionId: number) => { intro: string; nodo: ReactNode } | null;
export const VotacionesCtx = createContext<VerVotacion | null>(null);
export const useVerVotacion = (id: number) => useContext(VotacionesCtx)?.(id) ?? null;

const HORA = 3_600_000;
const DIA = 24 * HORA;

/** «quedan 2 días», «queda 1 hora», «plazo cumplido». */
export function quedan(fecha: string): string {
  const ms = Date.parse(fecha) - Date.now();
  if (ms <= 0) return "plazo cumplido";
  if (ms >= 2 * DIA) return `quedan ${Math.floor(ms / DIA)} días`;
  if (ms >= HORA) { const h = Math.floor(ms / HORA); return h === 1 ? "queda 1 hora" : `quedan ${h} horas`; }
  const m = Math.max(1, Math.floor(ms / 60_000));
  return m === 1 ? "queda 1 minuto" : `quedan ${m} minutos`;
}
const fechaLarga = (f: string) => new Date(f).toLocaleString("es-ES", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const abierta = (v: Votacion) => !v.cerrada_at && Date.parse(v.cierra_at) > Date.now();

/** Las opciones, con cuántos y quiénes (si se ve) y una barra sobre el total de votantes. */
function Opciones({ v, yo, elegir, ocupado }: { v: Votacion; yo?: string; elegir?: (n: number) => void; ocupado?: boolean }) {
  const total = Math.max(1, v.votantes.length);
  return (
    <ol className="vot-opciones">
      {v.opciones.map((o, i) => {
        const n = i + 1;
        const quienes = v.votos?.filter((x) => x.opcion === n) ?? [];
        const mia = v.mi_voto?.opcion === n;
        const gana = v.ganadora === n;
        const dentro = (
          <>
            {v.votos && <span className="vot-barra" style={{ width: `${(quienes.length / total) * 100}%` }} aria-hidden="true" />}
            <span className="vot-num" aria-hidden="true">{n}</span>
            <span className="vot-texto">
              <b>{o}</b>{gana && <span className="vot-gana"> ✓ Decidido</span>}
              {quienes.length > 0 && <span className="vot-quienes">{listaY(quienes.map((q) => (q.jugador_id === yo ? "tú" : q.nombre)))}</span>}
            </span>
            {v.votos && <span className="vot-cuenta">{quienes.length}</span>}
            {mia && !v.votos && <span className="vot-cuenta">✓</span>}
          </>
        );
        return (
          <li key={n} className={`vot-opcion ${mia ? "mia" : ""} ${gana ? "gana" : ""}`}>
            {elegir
              ? <button type="button" disabled={ocupado} aria-pressed={mia} onClick={() => elegir(n)}>{dentro}</button>
              : <div>{dentro}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** El porqué de cada uno (si se ven los votos). */
function Notas({ v, yo }: { v: Votacion; yo?: string }) {
  const con = (v.votos ?? []).filter((x) => x.nota);
  if (!con.length) return null;
  return (
    <ul className="vot-notas">
      {con.map((x) => (
        <li key={x.jugador_id}>
          <b style={x.color ? { color: x.color } : undefined}>{x.jugador_id === yo ? "Tú" : x.nombre}</b>
          <span className="tenue-inline"> ({v.opciones[x.opcion - 1]})</span>: {x.nota}
        </li>
      ))}
    </ul>
  );
}

/** Plazo, quién falta y cómo acabó. */
function Pie({ v, yo }: { v: Votacion; yo?: string }) {
  const faltan = v.votantes.filter((x) => !x.ha_votado).map((x) => (x.id === yo ? "tú" : x.nombre));
  const partes: string[] = [];
  if (v.cerrada_at) partes.push(v.ganadora ? "Votación cerrada" : "Votación cerrada sin decidir");
  else if (abierta(v)) partes.push(`Se cierra el ${fechaLarga(v.cierra_at)} · ${quedan(v.cierra_at)}`);
  else partes.push("Plazo cumplido: decide el máster");
  if (!v.cerrada_at) partes.push(faltan.length ? `Faltan ${listaY(faltan)}` : "Han votado todos");
  if (v.secreta && !v.cerrada_at) partes.push(yo ? "Voto secreto: se ve al cerrar" : "Voto secreto (tú lo ves)");
  return <p className="nota vot-pie">{partes.join(" · ")}.</p>;
}

/* -------------------------------------------------------------- jugador -- */
function VotacionJugador({ v, jugadorId }: { v: Votacion; jugadorId: string }) {
  const qc = useQueryClient();
  const [nota, setNota] = useState<string | null>(null); // null: el campo del porqué, cerrado
  const mandar = useMutation({
    mutationFn: ({ opcion, texto }: { opcion: number | null; texto: string }) => votar(jugadorId, v.id, opcion, texto),
    onSuccess: async () => {
      setNota(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["votaciones", jugadorId] }),
        qc.invalidateQueries({ queryKey: ["mis-votaciones", jugadorId] }),
      ]);
    },
  });
  const puede = v.puedo && abierta(v);
  return (
    <div className="votacion">
      <p className="vot-pregunta"><span aria-hidden="true">🗳️</span> {v.pregunta}</p>
      <Opciones v={v} yo={jugadorId} ocupado={mandar.isPending}
        elegir={puede ? (n) => n !== v.mi_voto?.opcion && mandar.mutate({ opcion: n, texto: v.mi_voto?.nota ?? "" }) : undefined} />
      <Notas v={v} yo={jugadorId} />
      {puede && !v.mi_voto && <p className="nota">Toca una opción para votar. Puedes cambiarlo hasta el cierre.</p>}
      {puede && v.mi_voto && (nota === null ? (
        <div className="fila-botones">
          <button type="button" className="boton chico secundario" onClick={() => setNota(v.mi_voto!.nota)}>
            {v.mi_voto.nota ? "Cambiar tu porqué" : "Decir por qué"}
          </button>
          <button type="button" className="boton chico secundario" disabled={mandar.isPending}
            onClick={() => mandar.mutate({ opcion: null, texto: "" })}>Quitar mi voto</button>
        </div>
      ) : (
        <form className="vot-porque" onSubmit={(e) => { e.preventDefault(); mandar.mutate({ opcion: v.mi_voto!.opcion, texto: nota }); }}>
          <input className="campo" maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} autoFocus
            placeholder="Lo que dice tu personaje (lo ve el grupo)" />
          <div className="fila">
            <button type="button" className="boton chico secundario" onClick={() => setNota(null)}>Cancelar</button>
            <button className="boton chico" disabled={mandar.isPending}>Guardar</button>
          </div>
        </form>
      ))}
      {!v.puedo && !v.cerrada_at && <p className="nota">En esta no votas.</p>}
      {mandar.error && <p className="error">{mandar.error.message}</p>}
      <Pie v={v} yo={jugadorId} />
    </div>
  );
}

/** Para el hilo del jugador: las votaciones del hilo, listas para la tarjeta. */
export function useVotacionesJugador(jugadorId: string, raiz: number): VerVotacion {
  const datos = useQuery({ queryKey: ["votaciones", jugadorId, raiz], queryFn: () => votacionesHilo(jugadorId, raiz), enabled: nubeConfigurada, refetchInterval: 20_000 });
  return (id) => {
    const v = datos.data?.find((x) => x.publicacion_id === id);
    return v ? { intro: v.intro, nodo: <VotacionJugador v={v} jugadorId={jugadorId} /> } : null;
  };
}

/** «🗳️ Falta tu voto: …», encima de las pestañas, mientras haya alguna sin votar. */
export function AvisoVotacion({ jugadorId }: { jugadorId: string }) {
  const { pathname } = useLocation();
  const datos = useQuery({ queryKey: ["mis-votaciones", jugadorId], queryFn: () => misVotaciones(jugadorId), enabled: nubeConfigurada, refetchInterval: 120_000 });
  const faltan = (datos.data ?? []).filter((v) => !v.votado && Date.parse(v.cierra_at) > Date.now());
  const v = faltan.find((x) => !pathname.endsWith(`/cronica/${x.raiz_id}`));
  if (!v) return null;
  return (
    <Link to="/j/$jugadorId/cronica/$hiloId" params={{ jugadorId, hiloId: String(v.raiz_id) }} className="pagina invitacion-lectura aviso-tiempo">
      <span aria-hidden="true">🗳️</span>
      <span><b>Falta tu voto</b>: {v.pregunta} <span className="tenue-inline">· {quedan(v.cierra_at)}{faltan.length > 1 ? ` · y ${faltan.length - 1} más` : ""}</span></span>
      <span className="boton chico">Votar</span>
    </Link>
  );
}

/* --------------------------------------------------------------- máster -- */
const masPlazo = (v: Votacion, horas: number) => new Date(Math.max(Date.now(), Date.parse(v.cierra_at)) + horas * HORA).toISOString();

function VotacionMaster({ v, alCambiar }: { v: Votacion; alCambiar: () => void }) {
  const [cerrando, setCerrando] = useState(false);
  // La más votada, si no hay empate.
  const cuentas = v.opciones.map((_, i) => (v.votos ?? []).filter((x) => x.opcion === i + 1).length);
  const max = Math.max(...cuentas);
  const sugerida = max > 0 && cuentas.filter((c) => c === max).length === 1 ? cuentas.indexOf(max) + 1 : 0;
  const [ganadora, setGanadora] = useState(0);
  const [publicar, setPublicar] = useState(true);
  const [texto, setTexto] = useState("");
  const cerrar = useMutation({ mutationFn: () => cerrarVotacion(v.id, ganadora || null, publicar, texto), onSuccess: () => { setCerrando(false); alCambiar(); } });
  const plazo = useMutation({ mutationFn: (horas: number) => cambiarPlazoVotacion(v.id, masPlazo(v, horas)), onSuccess: alCambiar });
  const abrirCierre = () => { setGanadora(sugerida); setCerrando(true); };
  return (
    <div className="votacion">
      <p className="vot-pregunta"><span aria-hidden="true">🗳️</span> {v.pregunta}</p>
      <Opciones v={v} />
      <Notas v={v} />
      <Pie v={v} />
      {!v.cerrada_at && (cerrando ? (
        <div className="form-master vot-cerrar">
          <label><span className="etiqueta">Qué se decide</span>
            <select className="campo" value={ganadora} onChange={(e) => setGanadora(Number(e.target.value))}>
              <option value={0}>Sin decidir</option>
              {v.opciones.map((o, i) => <option key={i} value={i + 1}>{o} ({cuentas[i]})</option>)}
            </select>
          </label>
          <label className="casilla-linea">
            <input type="checkbox" checked={publicar} onChange={(e) => setPublicar(e.target.checked)} /> Publicar el resultado en el hilo
          </label>
          {publicar && <CampoTexto placeholder="Lo que pasa ahora (opcional)" valor={texto} cambiar={setTexto} rows={3} maxLength={3000} />}
          {cerrar.error && <p className="error">{cerrar.error.message}</p>}
          <div className="fila">
            <button type="button" className="boton chico secundario" onClick={() => setCerrando(false)}>Cancelar</button>
            <button type="button" className="boton chico" disabled={cerrar.isPending} onClick={() => cerrar.mutate()}>
              {cerrar.isPending ? "Cerrando…" : "Cerrar la votación"}
            </button>
          </div>
        </div>
      ) : (
        <div className="fila-botones">
          <button type="button" className="boton chico" onClick={abrirCierre}>Cerrar…</button>
          <button type="button" className="boton chico secundario" disabled={plazo.isPending} onClick={() => plazo.mutate(24)}>+1 día de plazo</button>
          <button type="button" className="boton chico secundario" disabled={plazo.isPending} onClick={() => plazo.mutate(48)}>+2 días</button>
        </div>
      ))}
      {plazo.error && <p className="error">{plazo.error.message}</p>}
    </div>
  );
}

/** Para el hilo del máster. */
export function useVotacionesMaster(raiz: number, activo: boolean): VerVotacion {
  const qc = useQueryClient();
  const datos = useQuery({ queryKey: ["votaciones-master", raiz], queryFn: () => votacionesHiloMaster(raiz), enabled: activo, refetchInterval: 20_000 });
  const alCambiar = () => {
    qc.invalidateQueries({ queryKey: ["votaciones-master"] });
    qc.invalidateQueries({ queryKey: ["votaciones-abiertas"] });
    qc.invalidateQueries({ queryKey: ["hilo-master"] });
  };
  return (id) => {
    const v = datos.data?.find((x) => x.publicacion_id === id);
    return v ? { intro: v.intro, nodo: <VotacionMaster v={v} alCambiar={alCambiar} /> } : null;
  };
}

/* ---------------------------------------------------- abrir una votación -- */
export type CamposVot = { pregunta: string; opciones: string[]; cierra: string; votantes: string[]; secreta: boolean };
/** datetime-local (hora del móvil) ↔ ISO. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const dentroDe = (horas: number) => local(new Date(Date.now() + horas * HORA));
export const votacionVacia = (): CamposVot => ({ pregunta: "", opciones: ["", ""], cierra: dentroDe(48), votantes: [], secreta: false });
const PLAZOS: [string, number][] = [["12 h", 12], ["1 día", 24], ["2 días", 48], ["3 días", 72], ["1 semana", 168]];

/** ¿Se puede abrir? (pregunta y dos opciones distintas). */
export function votacionLista(c: CamposVot): boolean {
  const ops = new Set(c.opciones.map((o) => o.trim()).filter(Boolean));
  return !!c.pregunta.trim() && ops.size >= 2 && !!c.cierra;
}
export const aNueva = (c: CamposVot, intro: string): NuevaVotacion => ({
  intro: intro.trim(), pregunta: c.pregunta.trim(), opciones: c.opciones.map((o) => o.trim()).filter(Boolean),
  cierra: new Date(c.cierra).toISOString(), votantes: c.votantes, secreta: c.secreta,
});

/** Pregunta, opciones, plazo, quién vota y si es secreta. `pjs`: los que pueden votar (activos, sin PNJ). */
export function CamposVotacion({ valor: c, cambiar, pjs, notaVotantes }: { valor: CamposVot; cambiar: (c: CamposVot) => void; pjs: Jugador[]; notaVotantes: string }) {
  const ponerOpcion = (i: number, t: string) => cambiar({ ...c, opciones: c.opciones.map((o, j) => (j === i ? t : o)) });
  const alternar = (id: string) => cambiar({ ...c, votantes: c.votantes.includes(id) ? c.votantes.filter((x) => x !== id) : [...c.votantes, id] });
  return (
    <div className="vot-campos">
      <label><span className="etiqueta">🗳️ Pregunta</span>
        <input className="campo" maxLength={200} value={c.pregunta} onChange={(e) => cambiar({ ...c, pregunta: e.target.value })} placeholder="¿Adónde vais esta noche?" />
      </label>
      <div>
        <span className="etiqueta">Opciones</span>
        <ol className="vot-editar-opciones">
          {c.opciones.map((o, i) => (
            <li key={i} className="fila">
              <input className="campo" maxLength={100} value={o} onChange={(e) => ponerOpcion(i, e.target.value)}
                placeholder={["Al molino", "Al cementerio", "Esperar a mañana"][i] ?? "Otra opción"} aria-label={`Opción ${i + 1}`} />
              {c.opciones.length > 2 && (
                <button type="button" className="quitar" title="Quitar la opción" onClick={() => cambiar({ ...c, opciones: c.opciones.filter((_, j) => j !== i) })}>×</button>
              )}
            </li>
          ))}
        </ol>
        {c.opciones.length < 8 && (
          <button type="button" className="boton chico secundario" onClick={() => cambiar({ ...c, opciones: [...c.opciones, ""] })}>＋ Opción</button>
        )}
      </div>
      <div>
        <span className="etiqueta">Plazo</span>
        <div className="chips">
          {PLAZOS.map(([t, h]) => (
            <button key={h} type="button" className="chip" onClick={() => cambiar({ ...c, cierra: dentroDe(h) })}>{t}</button>
          ))}
        </div>
        <input className="campo" type="datetime-local" value={c.cierra} onChange={(e) => cambiar({ ...c, cierra: e.target.value })} aria-label="Se cierra" />
        {c.cierra && <p className="nota">Se cierra el {fechaLarga(new Date(c.cierra).toISOString())}.</p>}
      </div>
      {pjs.length > 0 && (
        <div>
          <span className="etiqueta">Votan <span className="tenue-inline">({notaVotantes})</span></span>
          <div className="chips">
            {pjs.map((j) => (
              <button key={j.id} type="button" aria-pressed={c.votantes.includes(j.id)} className={`chip ${c.votantes.includes(j.id) ? "activo" : ""}`}
                onClick={() => alternar(j.id)}>{nombrePj(j)}</button>
            ))}
          </div>
        </div>
      )}
      <label className="casilla-linea">
        <input type="checkbox" checked={c.secreta} onChange={(e) => cambiar({ ...c, secreta: e.target.checked })} /> Voto secreto (no se ve quién votó qué hasta cerrarla)
      </label>
    </div>
  );
}
