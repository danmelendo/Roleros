import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useParams, useRouter } from "@tanstack/react-router";
import { borrarRegla, guardarRegla, ordenarReglas, reglasJugador, reglasMaster, type Regla, type ReglaMaster } from "../lib/api";
import { nubeConfigurada } from "../lib/supabase";
import { useSesion } from "../lib/sesion";
import { haceCuanto } from "../lib/formato";
import { sinFormato } from "../lib/discordmd";
import { CampoTexto, TextoDiscord } from "../components/TextoDiscord";
import { Ojo } from "../components/Ojo";

/* Las reglas de la campaña: el compendio de PF1e (reglas/*.md, subido con
   scripts/reglas-subir.mjs) y lo que escriba el máster, con el formato de
   Discord, por categorías. El jugador ve un índice de tarjetas por categoría
   (con buscador) y cada apartado en su propia página: /j/<id>/reglas/<regla>.
   Un apartado oculto es un borrador (o una regla de la casa sin activar): solo
   lo ve el máster. */

const SIN_CATEGORIA = "Otras";
/** Los apartados agrupados por categoría, en el orden en que sale cada una. */
function porCategoria<T extends Regla>(rs: T[]): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const r of rs) {
    const c = r.categoria?.trim() || SIN_CATEGORIA;
    m.set(c, [...(m.get(c) ?? []), r]);
  }
  return [...m];
}

const ICONOS: Record<string, string> = {
  "lo basico": "🎲", combate: "⚔", magia: "✨", estados: "💫", habilidades: "🗝",
  aventura: "🧭", "reglas de la casa": "🏠", artesania: "⚒", conjuros: "📖", clases: "🛡", equipo: "🎒",
};
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const icono = (c: string) => ICONOS[normal(c)] ?? "📜";

/** El primer párrafo, sin formato y corto: lo que se lee en la tarjeta. */
function entradilla(texto: string, largo = 110): string {
  // El primer párrafo que no sea un título (## …) ni la línea de fuentes (-# …).
  const parrafo = texto.replace(/\r/g, "").split(/\n\s*\n/)
    .map((p) => p.split("\n").filter((l) => !/^\s*-?#/.test(l)).join("\n").trim())
    .find(Boolean) ?? "";
  const t = sinFormato(parrafo);
  return t.length <= largo ? t : `${t.slice(0, t.lastIndexOf(" ", largo) > 60 ? t.lastIndexOf(" ", largo) : largo)}…`;
}

/** Buscando: el trozo del texto donde sale lo buscado, con ello marcado. */
function trozo(texto: string, q: string): React.ReactNode {
  const plano = sinFormato(texto);
  const i = normal(plano).indexOf(q);
  if (i < 0) return entradilla(texto);
  const desde = Math.max(0, plano.lastIndexOf(" ", Math.max(0, i - 45)));
  const hasta = Math.min(plano.length, i + q.length + 60);
  return (
    <>
      {desde > 0 && "…"}{plano.slice(desde, i).trimStart()}<mark>{plano.slice(i, i + q.length)}</mark>{plano.slice(i + q.length, hasta)}{hasta < plano.length && "…"}
    </>
  );
}

// Lo buscado se conserva al abrir un apartado y volver al índice.
let buscado = "";

/** Índice de tarjetas por categoría, con buscador. Lo usan el jugador y la vista previa del máster. */
function IndiceReglas({ reglas, abrir, ultima }: { reglas: Regla[]; abrir: (id: number) => void; ultima?: number }) {
  const [buscar, setBuscar] = useState(buscado);
  const q = normal(buscar.trim());
  const vistas = useMemo(() => (q ? reglas.filter((r) => normal(r.titulo).includes(q) || normal(sinFormato(r.texto)).includes(q)) : reglas), [reglas, q]);
  const grupos = porCategoria(vistas);
  useEffect(() => { buscado = buscar; }, [buscar]);
  // Al volver de un apartado, su tarjeta a la vista.
  useEffect(() => {
    if (ultima != null) document.getElementById(`regla-${ultima}`)?.scrollIntoView({ block: "center" });
    else window.scrollTo(0, 0);
  }, [ultima]);

  if (!reglas.length) return <section className="pagina"><h2>Reglas</h2><p className="nota">Todavía no hay reglas escritas.</p></section>;
  return (
    <>
      <section className="pagina reglas-indice">
        <h2>Reglas</h2>
        <input className="campo" type="search" placeholder="Buscar en las reglas…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        {!q && porCategoria(reglas).length > 1 && (
          <div className="reglas-saltos">
            {porCategoria(reglas).map(([c, rs]) => (
              <button key={c} type="button" className="chip"
                onClick={() => document.getElementById(`cat-${normal(c).replace(/\W+/g, "-")}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                {icono(c)} {c} <small>{rs.length}</small>
              </button>
            ))}
          </div>
        )}
        {q && <p className="nota">{vistas.length ? `${vistas.length} ${vistas.length === 1 ? "apartado" : "apartados"} con «${buscar.trim()}».` : `Nada que diga «${buscar.trim()}».`}</p>}
      </section>
      {grupos.map(([c, rs]) => (
        <section key={c} className="reglas-campo" id={`cat-${normal(c).replace(/\W+/g, "-")}`}>
          <h2 className="reglas-campo-titulo"><span aria-hidden>{icono(c)}</span> {c} <small>{rs.length}</small></h2>
          <div className="reglas-cartas">
            {rs.map((r) => (
              <button key={r.id} id={`regla-${r.id}`} type="button" className="pagina regla-carta" onClick={() => abrir(r.id)}>
                <span className="regla-carta-titulo">{r.titulo}</span>
                <span className="regla-carta-texto">{q ? trozo(r.texto, q) : entradilla(r.texto)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

/** Un apartado en su página, con la vuelta al índice y el anterior y el siguiente de su categoría. */
function ApartadoRegla({ reglas, id, abrir, volver, pie }: {
  reglas: Regla[]; id: number; abrir: (id: number) => void; volver: () => void; pie?: (r: Regla) => React.ReactNode;
}) {
  const r = reglas.find((x) => x.id === id);
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  if (!r) return (
    <section className="pagina">
      <p className="nota">Ese apartado ya no está.</p>
      <button type="button" className="boton chico" onClick={volver}>← Índice</button>
    </section>
  );
  const c = r.categoria?.trim() || SIN_CATEGORIA;
  const hermanas = reglas.filter((x) => (x.categoria?.trim() || SIN_CATEGORIA) === c);
  const i = hermanas.findIndex((x) => x.id === r.id);
  const antes = hermanas[i - 1];
  const despues = hermanas[i + 1];
  return (
    <>
      <div className="fila regla-migas">
        <button type="button" className="boton chico claro" onClick={volver}>← Índice</button>
        <span className="regla-migas-campo">{icono(c)} {c} · {i + 1} de {hermanas.length}</span>
      </div>
      <article className="pagina regla-abierta">
        <p className="regla-abierta-campo etiqueta">{icono(c)} {c}</p>
        <h2>{r.titulo}</h2>
        {r.texto.trim() ? <TextoDiscord className="regla-texto" texto={r.texto} /> : <p className="nota">Sin texto todavía.</p>}
        <p className="regla-meta etiqueta">Actualizado {haceCuanto(r.updated_at)}</p>
        {pie?.(r)}
      </article>
      {(antes || despues) && (
        <nav className="regla-vecinas">
          {antes ? (
            <button type="button" className="pagina regla-carta" onClick={() => abrir(antes.id)}>
              <span className="etiqueta">← Anterior</span>
              <span className="regla-carta-titulo">{antes.titulo}</span>
            </button>
          ) : <span />}
          {despues ? (
            <button type="button" className="pagina regla-carta siguiente" onClick={() => abrir(despues.id)}>
              <span className="etiqueta">Siguiente →</span>
              <span className="regla-carta-titulo">{despues.titulo}</span>
            </button>
          ) : <span />}
        </nav>
      )}
    </>
  );
}

// Si el apartado se abrió desde el índice, «← Índice» es volver atrás (y el botón de atrás del móvil hace lo mismo).
let desdeIndice = false;

/** El jugador: /j/<id>/reglas y /j/<id>/reglas/<regla>. */
export function Reglas() {
  const { jugadorId, reglaId } = useParams({ strict: false }) as { jugadorId: string; reglaId?: string };
  const navigate = useNavigate();
  const router = useRouter();
  const reglas = useQuery({ queryKey: ["reglas", jugadorId], queryFn: () => reglasJugador(jugadorId), enabled: nubeConfigurada });
  const [ultima, setUltima] = useState<number>();
  const id = reglaId ? Number(reglaId) : undefined;
  useEffect(() => { if (id != null) setUltima(id); }, [id]);

  const abrir = (n: number) => {
    const deIndice = id == null;
    if (deIndice) desdeIndice = true;
    // Entre apartados se reemplaza: atrás siempre vuelve al índice.
    navigate({ to: "/j/$jugadorId/reglas/$reglaId", params: { jugadorId, reglaId: String(n) }, replace: !deIndice });
  };
  const volver = () => {
    if (desdeIndice) { desdeIndice = false; router.history.back(); }
    else navigate({ to: "/j/$jugadorId/reglas", params: { jugadorId }, replace: true });
  };

  if (!reglas.data) return <p className="tenue-claro">{reglas.error?.message ?? "Cargando…"}</p>;
  return (
    <div className="reglas">
      {id != null
        ? <ApartadoRegla reglas={reglas.data} id={id} abrir={abrir} volver={volver} />
        : <IndiceReglas reglas={reglas.data} abrir={abrir} ultima={ultima} />}
    </div>
  );
}

/* ---------------------------------------------------------- el máster -- */

function Editor({ r, siguiente, categorias, alCerrar }: { r?: ReglaMaster; siguiente: number; categorias: string[]; alCerrar: () => void }) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState(r?.titulo ?? "");
  const [texto, setTexto] = useState(r?.texto ?? "");
  const [categoria, setCategoria] = useState(r?.categoria ?? "");
  const refrescar = () => qc.invalidateQueries({ queryKey: ["reglas-master"] });
  const guardar = useMutation({
    mutationFn: () => guardarRegla({ id: r?.id, titulo: titulo.trim(), texto, categoria: categoria.trim() || null, orden: r?.orden ?? siguiente, visible: r?.visible ?? false }),
    onSuccess: () => { refrescar(); alCerrar(); },
  });
  const borrar = useMutation({ mutationFn: () => borrarRegla(r!.id), onSuccess: () => { refrescar(); alCerrar(); } });
  const cambiado = titulo.trim() !== (r?.titulo ?? "") || texto !== (r?.texto ?? "") || categoria.trim() !== (r?.categoria ?? "");
  return (
    <form className="form-master" onSubmit={(e) => { e.preventDefault(); if (titulo.trim() && cambiado) guardar.mutate(); }}>
      <label>
        <span className="etiqueta">Título</span>
        <input className="campo" value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} placeholder="Tiradas, Descansos, Cómo se escribe…" />
      </label>
      <label>
        <span className="etiqueta">Categoría</span>
        <input className="campo" value={categoria} maxLength={60} list="reglas-categorias" onChange={(e) => setCategoria(e.target.value)} placeholder="Combate, Magia, Casa…" />
        <datalist id="reglas-categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      {r?.clave && <p className="nota">Es del compendio de PF1e (reglas/{r.clave}.md): si se vuelve a subir, lo cambiado aquí se pisa. Mejor corregirlo en el fichero.</p>}
      <CampoTexto etiqueta="Texto" valor={texto} cambiar={setTexto} rows={12} maxLength={20000}
        placeholder={"## Subtítulo\nTexto con **negrita**, *cursiva* y listas:\n- una cosa\n- otra"} />
      {(guardar.error ?? borrar.error) && <p className="error">{(guardar.error ?? borrar.error)!.message}</p>}
      <div className="fila acciones-pie">
        {r ? (
          <button type="button" className="boton chico secundario" disabled={borrar.isPending}
            onClick={() => confirm(`¿Borrar «${r.titulo}»?`) && borrar.mutate()}>Borrar</button>
        ) : <span />}
        <div className="fila">
          <button type="button" className="boton chico secundario" onClick={alCerrar}>Cancelar</button>
          <button type="submit" className="boton chico" disabled={!titulo.trim() || !cambiado || guardar.isPending}>
            {guardar.isPending ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </form>
  );
}

/** El biombo: /master/reglas. Los apartados por categoría, cada uno en su tarjeta con su ojo (visible u oculto), orden y edición; y cómo lo ven los jugadores. */
export function MasterReglas() {
  const { sesion, esMaster, comprobando } = useSesion();
  const qc = useQueryClient();
  const reglas = useQuery({ queryKey: ["reglas-master"], queryFn: reglasMaster, enabled: esMaster });
  const [editando, setEditando] = useState<number | "nueva" | null>(null);
  const [previa, setPrevia] = useState(false);
  const [leyendo, setLeyendo] = useState<number>();
  const [ultima, setUltima] = useState<number>();
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const refrescar = () => qc.invalidateQueries({ queryKey: ["reglas-master"] });
  const ver = useMutation({ mutationFn: (r: ReglaMaster) => guardarRegla({ ...r, visible: !r.visible }), onSuccess: refrescar });
  const mover = useMutation({ mutationFn: ordenarReglas, onSuccess: refrescar });

  if (comprobando) return <main className="pantalla"><p className="tenue-claro">Comprobando…</p></main>;
  if (!sesion || !esMaster) return <Navigate to="/master" />;

  const lista = reglas.data ?? [];
  const siguiente = lista.reduce((n, r) => Math.max(n, r.orden), 0) + 1;
  const grupos = porCategoria(lista);
  const categorias = grupos.map(([c]) => c);
  // Subir o bajar dentro de su categoría: se cambian el orden con el vecino.
  const intercambiar = (a: ReglaMaster, b: ReglaMaster) =>
    mover.mutate(a.orden === b.orden ? [{ id: a.id, orden: b.orden - 1 }] : [{ id: a.id, orden: b.orden }, { id: b.id, orden: a.orden }]);
  const plegar = (c: string) => setAbiertas((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  const visibles = lista.filter((r) => r.visible);

  return (
    <main className="pantalla">
      <header className="cabecera">
        <Link to="/master" className="enlace-tenue">← Biombo</Link>
        <h1>Reglas</h1>
        <p className="sub">Los apartados con el ojo abierto los leen los jugadores; los cerrados son borradores.</p>
      </header>

      <div className="fila reglas-botones">
        <button type="button" className="boton chico" disabled={editando !== null || previa} onClick={() => setEditando("nueva")}>+ Nuevo apartado</button>
        <button type="button" className="boton chico claro" onClick={() => { setPrevia((x) => !x); setLeyendo(undefined); }}>
          {previa ? "Editar" : "Ver como los jugadores"}
        </button>
      </div>

      {editando === "nueva" && <section className="pagina reglas-nueva"><Editor siguiente={siguiente} categorias={categorias} alCerrar={() => setEditando(null)} /></section>}

      {!reglas.data && <p className="tenue-claro">{reglas.error?.message ?? "Cargando…"}</p>}
      {previa ? (
        leyendo != null
          ? <ApartadoRegla reglas={visibles} id={leyendo} abrir={setLeyendo} volver={() => setLeyendo(undefined)} />
          : <IndiceReglas reglas={visibles} abrir={(n) => { setLeyendo(n); setUltima(n); }} ultima={ultima} />
      ) : (
        grupos.map(([c, rs]) => {
          const abierta = abiertas.has(c) || rs.some((r) => r.id === editando);
          return (
            <section key={c} className="reglas-campo">
              <button type="button" className="reglas-campo-titulo plegable" aria-expanded={abierta} onClick={() => plegar(c)}>
                <span aria-hidden>{icono(c)}</span> {c} <small>{rs.filter((r) => r.visible).length}/{rs.length} visibles</small>
                <span className="reglas-pliegue" aria-hidden>{abierta ? "▾" : "▸"}</span>
              </button>
              {abierta && (
                <div className="lista">
                  {rs.map((r, i) => (
                    <section key={r.id} className={`pagina regla-master ${r.visible ? "" : "oculta"}`}>
                        {editando === r.id ? (
                          <Editor r={r} siguiente={siguiente} categorias={categorias} alCerrar={() => setEditando(null)} />
                        ) : (
                          <>
                            <div className="fila regla-cabeza">
                              <Ojo estado={r.visible ? "propia" : false} que={`«${r.titulo}»`} ocupado={ver.isPending} onCambiar={() => ver.mutate(r)} />
                              <b className="regla-titulo">{r.titulo}</b>
                              <button type="button" className="quitar" title="Subir" disabled={i === 0 || mover.isPending} onClick={() => intercambiar(r, rs[i - 1])}>↑</button>
                              <button type="button" className="quitar" title="Bajar" disabled={i === rs.length - 1 || mover.isPending} onClick={() => intercambiar(r, rs[i + 1])}>↓</button>
                              <button type="button" className="boton chico secundario" disabled={editando !== null} onClick={() => setEditando(r.id)}>Editar</button>
                            </div>
                            <p className="nota">{r.visible ? "Visible" : "Oculto"} · {r.texto.trim() ? entradilla(r.texto, 120) : "sin texto"}</p>
                          </>
                        )}
                      </section>
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}
      {(ver.error ?? mover.error) && <p className="error">{(ver.error ?? mover.error)!.message}</p>}
    </main>
  );
}
