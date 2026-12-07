import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate } from "@tanstack/react-router";
import {
  borrarConocido, conocidosMaster, guardarConocido, nombrePj, ponerRetratoConocido, retratoConocidoMaster,
  type ConocidoMaster, type ConocidosMaster, type DatosConocido, type Jugador,
} from "../lib/api";
import { haceCuanto } from "../lib/formato";
import { useSesion } from "../lib/sesion";
import { reducir } from "../components/Retrato";
import { CampoTexto, TextoDiscord } from "../components/TextoDiscord";
import { CaraConocido } from "./Gente";
import { usePersonajesMaster } from "../lib/usarCampana";

/* Quién es quién, el lado del máster (/master/gente): los PNJ que conoce el
   grupo (o solo algunos PJ), con retrato, y lo que han anotado los jugadores.
   Se pueden traer los PNJ de los canales y los que tienen ficha. */

const alternar = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
const vacio: DatosConocido = { nombre: "", quien: "", descripcion: "", donde: "", grupo: "", visible: true, para: [] };

export function MasterGente() {
  const { sesion, esMaster, comprobando } = useSesion();
  const datos = useQuery({ queryKey: ["conocidos-master"], queryFn: conocidosMaster, enabled: esMaster, refetchInterval: 120_000 });
  const jugadores = usePersonajesMaster(esMaster);
  const [nuevo, setNuevo] = useState<DatosConocido | null>(null);
  const [q, setQ] = useState("");

  if (comprobando) return <main className="pantalla"><p className="tenue-claro">Comprobando…</p></main>;
  if (!sesion || !esMaster) return <Navigate to="/master" />;
  const volver = <Link to="/master" className="enlace-tenue">← Biombo</Link>;
  if (!datos.data) return <main className="pantalla">{volver}<p className="tenue-claro">{datos.error?.message ?? "Cargando…"}</p></main>;

  const { conocidos, pnjs, fichas } = datos.data;
  const pjs = (jugadores.data ?? []).filter((j) => j.activo && !j.pnj);
  const grupos = [...new Set(conocidos.map((c) => c.grupo))];
  const t = q.trim().toLocaleLowerCase("es");
  const lista = t ? conocidos.filter((c) => [c.nombre, c.quien, c.donde, c.grupo].some((x) => x.toLocaleLowerCase("es").includes(t))) : conocidos;
  const ctx = { pjs, grupos: grupos.filter(Boolean), fichas, todos: datos.data };

  return (
    <main className="pantalla">
      <header className="cabecera">
        {volver}
        <h1>Quién es quién</h1>
        <p className="sub">Los personajes que conoce el grupo, y lo que piensan de ellos.</p>
      </header>

      {nuevo ? (
        <FormConocido d={nuevo} ctx={ctx} cerrar={() => setNuevo(null)} />
      ) : (
        <div className="fila">
          <input className="campo" type="search" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className="boton chico" onClick={() => setNuevo({ ...vacio })}>＋ Nuevo</button>
        </div>
      )}

      {[...new Set(lista.map((c) => c.grupo))].map((g) => (
        <div key={g || "-"} className="gente-grupo">
          <h2 className="reglas-campo-titulo">{g || "Sin grupo"} <small>{lista.filter((c) => c.grupo === g).length}</small></h2>
          {lista.filter((c) => c.grupo === g).map((c) => <TarjetaMaster key={c.id} c={c} ctx={ctx} />)}
        </div>
      ))}
      {conocidos.length === 0 && <p className="tenue-claro">Aún no hay nadie. Añade a los PNJ que el grupo va conociendo, o tráelos de los canales.</p>}

      {(pnjs.length > 0 || fichas.length > 0) && (
        <section className="pagina">
          <h2>Traer de los canales y de las fichas</h2>
          <p className="nota">PNJ que ya tienes en la app y aún no están aquí. Al traerlos se abre el formulario, sin guardar.</p>
          <ul className="entradas gente-traer">
            {pnjs.map((p) => (
              <li key={`p${p.id}`} className="fila">
                <span>🎭 <b>{p.nombre}</b> <span className="tenue-inline">· #{p.canal}{p.descripcion ? ` · ${p.descripcion}` : ""}</span></span>
                <button type="button" className="boton chico secundario"
                  onClick={() => setNuevo({ ...vacio, nombre: p.nombre, quien: p.descripcion ?? "", donde: `#${p.canal}`, pnj_id: p.id, jugador_id: p.jugador_id })}>Traer</button>
              </li>
            ))}
            {fichas.map((f) => (
              <li key={`f${f.id}`} className="fila">
                <span>📜 <b>{f.nombre}</b> <span className="tenue-inline">· PNJ con ficha</span></span>
                <button type="button" className="boton chico secundario" onClick={() => setNuevo({ ...vacio, nombre: f.nombre, jugador_id: f.id })}>Traer</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

type Ctx = { pjs: Jugador[]; grupos: string[]; fichas: ConocidosMaster["fichas"]; todos: ConocidosMaster };

function TarjetaMaster({ c, ctx }: { c: ConocidoMaster; ctx: Ctx }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const refrescar = () => qc.invalidateQueries({ queryKey: ["conocidos-master"] });
  const borrar = useMutation({ mutationFn: () => borrarConocido(c.id), onSuccess: refrescar });
  const retrato = useMutation({
    mutationFn: async (f: File | null) => ponerRetratoConocido(c.id, f ? await reducir(f, [[480, 0.8], [360, 0.7], [280, 0.6]]) : null),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["retrato-conocido", c.id] }); refrescar(); },
  });
  if (editando) {
    return (
      <FormConocido ctx={ctx} cerrar={() => setEditando(false)} d={{
        id: c.id, nombre: c.nombre, quien: c.quien, descripcion: c.descripcion, donde: c.donde, grupo: c.grupo,
        visible: c.visible, para: c.para, orden: c.orden, pnj_id: c.pnj_id, jugador_id: c.jugador_id,
      }} />
    );
  }
  const quienes = c.para.map((id) => ctx.pjs.find((j) => j.id === id)).filter(Boolean).map((j) => nombrePj(j!));
  return (
    <article className={`pagina conocido ${c.visible ? "" : "oculto"}`}>
      <div className="conocido-cabeza">
        <CaraConocido c={c} cargar={retratoConocidoMaster} />
        <div className="conocido-quien">
          <h3>{c.nombre}</h3>
          {c.quien && <p className="conocido-oficio">{c.quien}</p>}
          {c.donde && <p className="jugador-meta">📍 {c.donde}</p>}
          <p className="jugador-meta">
            {!c.visible ? "👁 Oculto: no lo ve nadie" : quienes.length ? `🔒 Solo ${quienes.join(", ")}` : "Lo conoce todo el grupo"}
            {c.jugador_id && " · con ficha"}
          </p>
        </div>
      </div>
      {c.descripcion && <TextoDiscord texto={c.descripcion} />}
      {c.notas.length > 0 && (
        <ul className="conocido-notas">
          {c.notas.map((n) => (
            <li key={n.jugador_id}>
              <b style={n.color ? { color: n.color } : undefined}>{n.nombre}:</b> {n.texto}<span className="tenue-inline"> · {haceCuanto(n.updated_at)}</span>
            </li>
          ))}
        </ul>
      )}
      <input ref={archivo} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) retrato.mutate(f); e.target.value = ""; }} />
      <div className="fila acciones-pie">
        <div className="fila">
          <button type="button" className="boton chico secundario" disabled={retrato.isPending} onClick={() => archivo.current?.click()}>
            {retrato.isPending ? "Subiendo…" : c.retrato ? "📷 Cambiar" : "📷 Poner retrato"}
          </button>
          {c.retrato && <button type="button" className="boton chico secundario" disabled={retrato.isPending} onClick={() => retrato.mutate(null)} title="Quitar el retrato" aria-label="Quitar el retrato">✕</button>}
        </div>
        <div className="fila">
          <button type="button" className="boton chico secundario" disabled={borrar.isPending}
            onClick={() => confirm(`¿Borrar a ${c.nombre} de Quién es quién? Se pierden también las notas de los jugadores.`) && borrar.mutate()}>Borrar</button>
          <button type="button" className="boton chico" onClick={() => setEditando(true)}>Editar</button>
        </div>
      </div>
      {(retrato.error || borrar.error) && <p className="error">{(retrato.error ?? borrar.error)!.message}</p>}
    </article>
  );
}

function FormConocido({ d, ctx, cerrar }: { d: DatosConocido; ctx: Ctx; cerrar: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<DatosConocido>(d);
  const guardar = useMutation({
    mutationFn: () => guardarConocido(f),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["conocidos-master"] }); cerrar(); },
  });
  const campo = (k: "nombre" | "quien" | "donde" | "grupo", etiqueta: string, max: number, pista: string, lista?: string) => (
    <label><span className="etiqueta">{etiqueta}</span>
      <input className="campo" maxLength={max} value={f[k]} list={lista} placeholder={pista} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  );
  // La ficha que tiene, y las que quedan libres.
  const fichas = [...ctx.fichas, ...(f.jugador_id && !ctx.fichas.some((x) => x.id === f.jugador_id) ? [{ id: f.jugador_id, nombre: d.nombre }] : [])];
  return (
    <form className="pagina tl-form conocido-form" onSubmit={(e) => { e.preventDefault(); if (f.nombre.trim()) guardar.mutate(); }}>
      <h2>{d.id ? `Editar a ${d.nombre}` : "Nuevo personaje"}</h2>
      <div className="rejilla-campos ancha">
        {campo("nombre", "Nombre", 80, "Grigor")}
        {campo("quien", "Quién es", 120, "Posadero de La Rueda Rota")}
        {campo("donde", "Dónde lo conocisteis", 200, "En la posada, la primera noche")}
        {campo("grupo", "Grupo", 60, "La sede, La ciudad, Enemigos…", "grupos-conocidos")}
      </div>
      <datalist id="grupos-conocidos">{ctx.grupos.map((g) => <option key={g} value={g} />)}</datalist>
      <CampoTexto etiqueta="Lo que sabe el grupo" valor={f.descripcion} cambiar={(v) => setF({ ...f, descripcion: v })} rows={4} maxLength={2000}
        placeholder="Calvo, risueño y siempre con un trapo al hombro. Debe dinero a medio barrio." />
      <label className="casilla-linea"><input type="checkbox" checked={f.visible} onChange={(e) => setF({ ...f, visible: e.target.checked })} /> Lo ven los jugadores</label>
      {f.visible && ctx.pjs.length > 0 && (
        <div>
          <span className="etiqueta">Lo conocen <span className="tenue-inline">(ninguno marcado: todos)</span></span>
          <div className="chips">
            {ctx.pjs.map((j) => (
              <button key={j.id} type="button" aria-pressed={f.para.includes(j.id)} className={`chip ${f.para.includes(j.id) ? "activo" : ""}`}
                onClick={() => setF({ ...f, para: alternar(f.para, j.id) })}>{nombrePj(j)}</button>
            ))}
          </div>
        </div>
      )}
      {fichas.length > 0 && (
        <label><span className="etiqueta">PNJ con ficha (su retrato, si no le pones otro)</span>
          <select className="campo" value={f.jugador_id ?? ""} onChange={(e) => setF({ ...f, jugador_id: e.target.value || null })}>
            <option value="">Ninguno</option>
            {fichas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </label>
      )}
      {!d.id && <p className="nota">El retrato se pone después de guardarlo.</p>}
      {guardar.error && <p className="error">{guardar.error.message}</p>}
      <div className="fila acciones-pie">
        <span />
        <div className="fila">
          <button type="button" className="boton chico secundario" onClick={cerrar}>Cancelar</button>
          <button className="boton chico" disabled={!f.nombre.trim() || guardar.isPending}>{guardar.isPending ? "Guardando…" : "Guardar"}</button>
        </div>
      </div>
    </form>
  );
}
