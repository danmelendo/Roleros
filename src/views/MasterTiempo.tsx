import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate } from "@tanstack/react-router";
import {
  abrirTiempoLibre, ajustarProyecto, cambiarTiempoLibre, cerrarTiempoLibre, devolverSemana, resolverSemanas, tiempoLibreMaster, tiempoLibrePasado,
  type Periodo, type Proyecto, type Semana, type TiempoLibreMaster,
} from "../lib/api";
import { haceCuanto, oro, oroConSigno } from "../lib/formato";
import { useSesion } from "../lib/sesion";
import { signo } from "../lib/tiradas";
import { ESTADO_PROYECTO, actividad, cifra, objetivo, unidad } from "../lib/tiempo";
import { TextoDiscord } from "../components/TextoDiscord";
import { FichaProyecto, Resultado, numero } from "./TiempoLibre";

/* Tiempo libre, el lado del máster (/master/tiempo): abrir un periodo entre
   misiones, ver qué hace cada PJ con sus semanas, aprobarlas (el servidor tira
   y apunta avance, oro y objetos) o devolverlas, y ajustar los proyectos. */

const SEMANAS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 26];
type Jug = TiempoLibreMaster["jugadores"][number];

/** Primero quien tiene semanas por aprobar; luego quien ha repartido algo; al final, quien nada. */
function porAtender(jugadores: Jug[], semanas: Semana[]): Jug[] {
  const peso = (j: Jug) => {
    const suyas = semanas.filter((s) => s.jugador_id === j.id);
    return suyas.some((s) => s.estado === "pendiente") ? 0 : suyas.length ? 1 : 2;
  };
  return [...jugadores].sort((a, b) => peso(a) - peso(b));
}

/** [1, 2, 4] sin repartir de 4 → tramos [[1, 2], [4]] (para no pintar una línea por semana). */
function tramos(ns: number[]): number[][] {
  const out: number[][] = [];
  for (const n of ns) {
    const ult = out[out.length - 1];
    if (ult && ult[ult.length - 1] === n - 1) ult.push(n);
    else out.push([n]);
  }
  return out;
}

export function MasterTiempo() {
  const { sesion, esMaster, comprobando } = useSesion();
  const datos = useQuery({ queryKey: ["tiempo-master"], queryFn: tiempoLibreMaster, enabled: esMaster, refetchInterval: 60_000 });

  if (comprobando) return <main className="pantalla"><p className="tenue-claro">Comprobando…</p></main>;
  if (!sesion || !esMaster) return <Navigate to="/master" />;

  const volver = <Link to="/master" className="enlace-tenue">← Biombo</Link>;
  if (!datos.data) return <main className="pantalla">{volver}<p className="tenue-claro">{datos.error?.message ?? "Cargando…"}</p></main>;
  const { periodo, semanas, proyectos, jugadores, pasados } = datos.data;
  const enCursoSinPeriodo = periodo ? [] : proyectos.filter((p) => p.estado === "en_curso");

  return (
    <main className="pantalla">
      <header className="cabecera">
        {volver}
        <h1>Tiempo libre</h1>
        <p className="sub">Entre misiones: qué hace cada personaje con sus semanas.</p>
      </header>

      {periodo ? <PeriodoAbierto periodo={periodo} semanas={semanas} jugadores={jugadores} /> : <FormPeriodo />}

      {periodo && porAtender(jugadores, semanas).map((j) => (
        <JugadorTiempo key={j.id} j={j} periodo={periodo}
          semanas={semanas.filter((s) => s.jugador_id === j.id)} proyectos={proyectos.filter((p) => p.jugador_id === j.id)} />
      ))}

      {enCursoSinPeriodo.length > 0 && (
        <section className="pagina">
          <h2>⚒ Proyectos en marcha</h2>
          <div className="lista">
            {enCursoSinPeriodo.map((p) => <ProyectoMaster key={p.id} p={p} quien={jugadores.find((j) => j.id === p.jugador_id)?.nombre} />)}
          </div>
        </section>
      )}

      {pasados.length > 0 && (
        <>
          <h2 className="reglas-campo-titulo">Anteriores <small>{pasados.length}</small></h2>
          {pasados.map((x) => <Pasado key={x.id} periodo={x} />)}
        </>
      )}
    </main>
  );
}

/* -------------------------------------------------------------- periodo -- */

function FormPeriodo({ periodo, cerrar }: { periodo?: Periodo; cerrar?: () => void }) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState(periodo?.titulo ?? "Entre misiones");
  const [semanas, setSemanas] = useState(periodo?.semanas ?? 2);
  const [nota, setNota] = useState(periodo?.nota ?? "");
  const guardar = useMutation({
    mutationFn: () => (periodo ? cambiarTiempoLibre(periodo.id, titulo.trim(), semanas, nota.trim()) : abrirTiempoLibre(titulo.trim(), semanas, nota.trim()).then(() => undefined)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tiempo-master"] }); cerrar?.(); },
  });
  const opciones = SEMANAS.includes(semanas) ? SEMANAS : [...SEMANAS, semanas].sort((a, b) => a - b);
  return (
    <form className="pagina tl-form" onSubmit={(e) => { e.preventDefault(); if (titulo.trim()) guardar.mutate(); }}>
      <h2>{periodo ? "Cambiar el tiempo libre" : "Abrir tiempo libre"}</h2>
      <div className="rejilla-campos ancha">
        <label><span className="etiqueta">Título</span>
          <input className="campo" maxLength={80} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </label>
        <label><span className="etiqueta">Semanas</span>
          <select className="campo" value={semanas} onChange={(e) => setSemanas(Number(e.target.value))}>
            {opciones.map((n) => <option key={n} value={n}>{n} {n === 1 ? "semana" : "semanas"}</option>)}
          </select>
        </label>
      </div>
      <label><span className="etiqueta">Nota para los jugadores (opcional)</span>
        <textarea className="campo" rows={3} maxLength={2000} value={nota} onChange={(e) => setNota(e.target.value)}
          placeholder="Dónde están, qué hay a mano (una forja, una biblioteca, un templo), qué se cuenta por ahí…" />
      </label>
      {!periodo && <p className="nota">Al abrirlo, a cada jugador le llega un aviso para que reparta sus semanas. Tú apruebas cada una: entonces tira la app y apunta el avance, el oro y los objetos.</p>}
      {periodo && semanas < periodo.semanas && <p className="nota">Las semanas sin resolver que se queden fuera se borran.</p>}
      {guardar.error && <p className="error">{guardar.error.message}</p>}
      <div className="fila acciones-pie">
        <span />
        <div className="fila">
          {cerrar && <button type="button" className="boton chico secundario" onClick={cerrar}>Cancelar</button>}
          <button className="boton chico" disabled={!titulo.trim() || guardar.isPending}>
            {guardar.isPending ? "Guardando…" : periodo ? "Guardar" : "Abrir y avisar"}
          </button>
        </div>
      </div>
    </form>
  );
}

function PeriodoAbierto({ periodo, semanas, jugadores }: { periodo: Periodo; semanas: Semana[]; jugadores: Jug[] }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const cerrar = useMutation({ mutationFn: () => cerrarTiempoLibre(periodo.id), onSuccess: () => qc.invalidateQueries({ queryKey: ["tiempo-master"] }) });
  if (editando) return <FormPeriodo periodo={periodo} cerrar={() => setEditando(false)} />;
  const pendientes = semanas.filter((s) => s.estado === "pendiente").length;
  const sinRepartir = jugadores.reduce((t, j) => t + periodo.semanas - semanas.filter((s) => s.jugador_id === j.id).length, 0);
  return (
    <section className="pagina tl-periodo">
      <h2>🕯️ {periodo.titulo}</h2>
      <p className="etiqueta">
        {periodo.semanas} {periodo.semanas === 1 ? "semana" : "semanas"} · abierto {haceCuanto(periodo.created_at)}
        {pendientes ? ` · ${pendientes} por aprobar` : ""}{sinRepartir ? ` · ${sinRepartir} sin repartir` : ""}
      </p>
      {periodo.nota && <TextoDiscord texto={periodo.nota} />}
      <div className="fila acciones-pie">
        <span />
        <div className="fila">
          <button type="button" className="boton chico secundario" disabled={cerrar.isPending}
            onClick={() => {
              const aviso = pendientes || sinRepartir ? " Las semanas sin resolver se quedan sin hacer." : "";
              if (confirm(`¿Cerrar «${periodo.titulo}»?${aviso}`)) cerrar.mutate();
            }}>
            Cerrar el periodo
          </button>
          <button type="button" className="boton chico secundario" onClick={() => setEditando(true)}>Cambiar</button>
        </div>
      </div>
      {cerrar.error && <p className="error">{cerrar.error.message}</p>}
    </section>
  );
}

/* ------------------------------------------------------------ jugadores -- */

type Extra = { nota: string; oro: string };

function JugadorTiempo({ j, periodo, semanas, proyectos }: { j: Jug; periodo: Periodo; semanas: Semana[]; proyectos: Proyecto[] }) {
  const qc = useQueryClient();
  const [extras, setExtras] = useState<Record<number, Extra>>({});
  const refrescar = () => qc.invalidateQueries({ queryKey: ["tiempo-master"] });
  const extraDe = (id: number): Extra => extras[id] ?? { nota: "", oro: "" };
  const cuerpo = (id: number) => {
    const e = extraDe(id);
    const o = numero(e.oro.replace("−", "-").replace(/^\+/, ""));
    return { id, nota: e.nota.trim() || undefined, oro: e.oro.trim() && Number.isFinite(o) && o !== 0 ? o : undefined };
  };
  const resolver = useMutation({
    mutationFn: (ids: number[]) => resolverSemanas(ids.map(cuerpo)),
    onSuccess: () => { setExtras({}); refrescar(); },
  });

  // Se aprueban en orden: las pendientes hasta la primera devuelta.
  const ordenadas = [...semanas].sort((a, b) => a.semana - b.semana);
  const aprobables: number[] = [];
  for (const s of ordenadas) {
    if (s.estado === "devuelta") break;
    if (s.estado === "pendiente") aprobables.push(s.id);
  }
  const numeros = Array.from({ length: periodo.semanas }, (_, i) => i + 1);
  const usados = new Set(semanas.map((s) => s.proyecto_id));
  const susProyectos = proyectos.filter((p) => p.estado === "en_curso" || usados.has(p.id));

  return (
    <section className="pagina tl-jugador">
      <div className="fila">
        <h2 className="tl-jugador-nombre">{j.nombre}{j.jugador && j.jugador !== j.nombre ? <span className="tenue-inline"> · {j.jugador}</span> : null}</h2>
        <span className="etiqueta">{oro(j.oro)}</span>
      </div>
      {semanas.length === 0 && <p className="hueco">Aún no ha repartido {periodo.semanas === 1 ? "su semana" : `sus ${periodo.semanas} semanas`}.</p>}
      {semanas.length > 0 && numeros.map((n) => {
        const s = semanas.find((x) => x.semana === n);
        if (!s) {
          // Las sin repartir, de tramo en tramo: solo se pinta la primera de cada uno.
          const t = tramos(numeros.filter((m) => !semanas.some((x) => x.semana === m))).find((r) => r.includes(n))!;
          if (t[0] !== n) return null;
          return (
            <div key={n} className="tl-semana-master libre">
              <b>{t.length === 1 ? `Semana ${n}` : `Semanas ${n}–${t[t.length - 1]}`}</b> <span className="tenue-inline">· sin repartir</span>
            </div>
          );
        }
        return (
          <SemanaMaster key={n} n={n} s={s} p={s?.proyecto_id ? proyectos.find((x) => x.id === s.proyecto_id) : undefined}
            extra={s ? extraDe(s.id) : undefined} ponerExtra={(e) => s && setExtras((x) => ({ ...x, [s.id]: e }))}
            aprobar={s && aprobables[0] === s.id ? () => resolver.mutate([s.id]) : undefined} ocupado={resolver.isPending} refrescar={refrescar} />
        );
      })}
      {aprobables.length > 1 && (
        <button type="button" className="boton chico" disabled={resolver.isPending} onClick={() => resolver.mutate(aprobables)}>
          {resolver.isPending ? "Tirando…" : `Aprobar y tirar las ${aprobables.length} pendientes`}
        </button>
      )}
      {resolver.error && <p className="error">{resolver.error.message}</p>}
      {susProyectos.length > 0 && (
        <details className="tl-sus-proyectos">
          <summary>⚒ Proyectos <small>({susProyectos.length})</small></summary>
          <div className="lista">
            {susProyectos.map((p) => <ProyectoMaster key={p.id} p={p} />)}
          </div>
        </details>
      )}
    </section>
  );
}

function SemanaMaster({ n, s, p, extra, ponerExtra, aprobar, ocupado, refrescar }: {
  n: number; s?: Semana; p?: Proyecto; extra?: Extra; ponerExtra: (e: Extra) => void;
  aprobar?: () => void; ocupado: boolean; refrescar: () => void;
}) {
  const devolver = useMutation({ mutationFn: () => devolverSemana(s!.id, extra?.nota ?? ""), onSuccess: refrescar });
  if (!s) return <div className="tl-semana-master libre"><b>Semana {n}</b> <span className="tenue-inline">· sin repartir</span></div>;
  const a = actividad(s.actividad);
  const info = s.que_info ?? p?.que_info ?? null;
  return (
    <div className={`tl-semana-master ${s.estado}`}>
      <p className="tl-que">
        <b>Semana {n}</b> · <span aria-hidden="true">{a.icono}</span> {a.nombre}
        {p && <>: <b>{p.nombre}</b>{p.cantidad > 1 ? ` ×${p.cantidad}` : ""}</>}
        {info && s.estado !== "resuelta" && <span className="tenue-inline"> · {info.nombre}{info.bono !== null ? ` ${signo(info.bono)}` : ""} · {s.modo === "10" ? "toma 10" : "dado"}</span>}
        {info?.error && s.estado === "pendiente" && <span className="error"> · {info.error}</span>}
      </p>
      {p && s.estado === "pendiente" && (
        <p className="jugador-meta">
          {cifra(p.avance)} de {cifra(objetivo(p))} {unidad(p)} · CD {p.cd}{p.deprisa ? ` (+${p.tipo === "mundano" ? 10 : 5} deprisa)` : ""}
          {p.materiales > 0 ? ` · paga ${oro(p.materiales)} de materiales` : ""}
        </p>
      )}
      {s.detalle && <p className="tl-detalle">{s.detalle}</p>}

      {s.estado === "pendiente" && extra && (
        <>
          <div className="tl-extra">
            <textarea className="campo" rows={2} maxLength={2000} value={extra.nota} onChange={(e) => ponerExtra({ ...extra, nota: e.target.value })}
              placeholder={s.actividad === "investigar" || s.actividad === "otra" ? "Lo que encuentra o lo que pasa (lo leerá el jugador)" : "Nota para el jugador (opcional)"} />
            <label className="tl-extra-oro">
              <span className="etiqueta">Oro ±</span>
              <input className="campo cifra" inputMode="decimal" value={extra.oro} placeholder="0" onChange={(e) => ponerExtra({ ...extra, oro: e.target.value.replace(/[^0-9.,+−-]/g, "") })} />
            </label>
          </div>
          <div className="fila acciones-pie">
            <span />
            <div className="fila">
              <button type="button" className="boton chico secundario" disabled={!extra.nota.trim() || devolver.isPending}
                title={extra.nota.trim() ? "" : "Escribe en la nota por qué se la devuelves"} onClick={() => devolver.mutate()}>
                Devolver
              </button>
              <button type="button" className="boton chico" disabled={!aprobar || ocupado}
                title={aprobar ? "" : "Antes, las semanas anteriores"} onClick={aprobar}>
                {ocupado ? "Tirando…" : "Aprobar y tirar"}
              </button>
            </div>
          </div>
          {devolver.error && <p className="error">{devolver.error.message}</p>}
        </>
      )}
      {s.estado === "devuelta" && (
        <p className="nota">Devuelta, a la espera del jugador{s.nota_master ? `: «${s.nota_master}»` : "."}</p>
      )}
      {s.estado === "resuelta" && <Resultado s={s} />}
      {s.estado === "anulada" && <p className="nota">Sin resolver.</p>}
    </div>
  );
}

/* ----------------------------------------------------------- proyectos -- */

function ProyectoMaster({ p, quien }: { p: Proyecto; quien?: string }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const inicial = () => ({
    nombre: p.nombre, precio: String(p.precio).replace(".", ","), cd: String(p.cd), cantidad: String(p.cantidad),
    materiales: String(p.materiales).replace(".", ","), avance: String(p.avance).replace(".", ","), deprisa: p.deprisa, estado: p.estado,
  });
  const [f, setF] = useState(inicial);
  const guardar = useMutation({
    mutationFn: () => ajustarProyecto(p.id, {
      nombre: f.nombre.trim(), precio: numero(f.precio), cd: Number(f.cd), cantidad: Number(f.cantidad) || 1,
      materiales: numero(f.materiales || "0"), avance: numero(f.avance || "0"), deprisa: f.deprisa, estado: f.estado,
    }),
    onSuccess: () => { setEditando(false); qc.invalidateQueries({ queryKey: ["tiempo-master"] }); },
  });
  const campo = (k: "precio" | "cd" | "cantidad" | "materiales" | "avance", etiqueta: string) => (
    <label><span className="etiqueta">{etiqueta}</span>
      <input className="campo cifra" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/[^0-9.,]/g, "") })} />
    </label>
  );
  return (
    <div className={`tl-proyecto ${p.estado}`}>
      <div className="fila">
        <b>{p.tipo === "mundano" ? "⚒" : "✨"} {p.nombre}{p.cantidad > 1 ? ` ×${p.cantidad}` : ""}{quien ? <span className="tenue-inline"> · {quien}</span> : null}</b>
        <span className={`sello ${p.estado === "terminado" ? "resuelta" : p.estado === "en_curso" ? "pendiente" : "rechazada"}`}>{ESTADO_PROYECTO[p.estado]}</span>
      </div>
      <FichaProyecto p={p} />
      {editando ? (
        <form className="tl-form" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
          <label><span className="etiqueta">Nombre</span><input className="campo" maxLength={120} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label>
          <div className="rejilla-campos">
            {campo("precio", p.tipo === "mundano" ? "Precio (po)" : "Precio base (po)")}
            {campo("cd", "CD")}
            {campo("cantidad", "Cuántos")}
            {campo("materiales", "Materiales por pagar (po)")}
            {campo("avance", `Avance (${unidad(p)})`)}
            <label><span className="etiqueta">Estado</span>
              <select className="campo" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value as Proyecto["estado"] })}>
                {(Object.keys(ESTADO_PROYECTO) as Proyecto["estado"][]).map((k) => <option key={k} value={k}>{ESTADO_PROYECTO[k]}</option>)}
              </select>
            </label>
          </div>
          <label className="casilla-linea"><input type="checkbox" checked={f.deprisa} onChange={(e) => setF({ ...f, deprisa: e.target.checked })} /> Deprisa</label>
          <p className="nota">Cambiar el estado o el avance no mete ni saca nada del equipo: eso, desde la ficha del jugador.</p>
          {guardar.error && <p className="error">{guardar.error.message}</p>}
          <div className="fila acciones-pie">
            <span />
            <div className="fila">
              <button type="button" className="boton chico secundario" onClick={() => setEditando(false)}>Cancelar</button>
              <button className="boton chico" disabled={guardar.isPending || !f.nombre.trim()}>{guardar.isPending ? "Guardando…" : "Guardar"}</button>
            </div>
          </div>
        </form>
      ) : (
        <div className="fila acciones-pie">
          <span />
          <button type="button" className="boton chico secundario" onClick={() => { setF(inicial()); setEditando(true); }}>Ajustar</button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- pasados -- */

function Pasado({ periodo }: { periodo: Periodo }) {
  const [abierto, setAbierto] = useState(false);
  const datos = useQuery({ queryKey: ["tiempo-pasado", periodo.id], queryFn: () => tiempoLibrePasado(periodo.id), enabled: abierto });
  const nombres = [...new Set((datos.data ?? []).map((s) => s.nombre))];
  return (
    <details className="pagina tl-pasado" onToggle={(e) => setAbierto((e.target as HTMLDetailsElement).open)}>
      <summary>
        <b>{periodo.titulo}</b> <span className="tenue-inline">· {periodo.semanas} {periodo.semanas === 1 ? "semana" : "semanas"} · cerrado {haceCuanto(periodo.cerrado_at ?? periodo.created_at)}</span>
      </summary>
      {periodo.nota && <TextoDiscord texto={periodo.nota} />}
      {!datos.data ? <p className="nota">{datos.error?.message ?? "Cargando…"}</p> : datos.data.length === 0 ? <p className="nota">No se resolvió ninguna semana.</p> : (
        nombres.map((n) => (
          <div key={n} className="tl-pasado-pj">
            <span className="etiqueta">{n}</span>
            <ul className="entradas">
              {datos.data!.filter((s) => s.nombre === n).map((s) => (
                <li key={s.id}>
                  <b>Semana {s.semana}</b> · {actividad(s.actividad).nombre}{s.proyecto ? `: ${s.proyecto}` : ""}
                  {s.resultado ? ` — ${s.resultado}` : s.nota_master ? ` — ${s.nota_master}` : ""}
                  {s.oro ? <span className="tenue-inline"> ({oroConSigno(s.oro)})</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </details>
  );
}
