import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate } from "@tanstack/react-router";
import {
  ajustarCampana,
  borrarPnj,
  crearJugador,
  deBaja as estaDeBaja,
  fichasDe,
  fondoCanal,
  guardarCanal,
  guardarPnj,
  listarCampanas,
  listarCanales,
  listarJugadores,
  nombrePj,
  pnjsMaster,
  ponerFondoCanal,
  quitarFondoCanal,
  type Campana,
  type Canal,
  type Jugador,
  type Pnj,
} from "../lib/api";
import { campanaMaster } from "../lib/campana";
import { useSesion } from "../lib/sesion";
import { Avisos } from "../components/Avisos";
import { Colores, COLORES } from "../components/Colores";
import { reducirImagen } from "../components/Imagenes";
import { usePnjsConFicha } from "../components/QuienHabla";

/* Configuración (/master/ajustes): lo que se toca de vez en cuando, fuera del
   biombo para que no tape las fichas. Todo es de la campaña elegida en el
   biombo: cómo se juega (por escrito, ficha secreta), los avisos, los canales
   de la crónica con sus PNJ, añadir jugadores y los que están de baja. */

function ComoSeJuega({ campana }: { campana: Campana }) {
  const qc = useQueryClient();
  const cambiar = useMutation({
    mutationFn: (c: { asincrona?: boolean; secreta?: boolean }) => ajustarCampana(campana.id, c.asincrona ?? null, c.secreta ?? null),
    onSuccess: () => qc.invalidateQueries(),
  });
  return (
    <section className="pagina">
      <h2>Cómo se juega</h2>
      <label className="casilla-linea">
        <input type="checkbox" checked={campana.asincrona} disabled={cambiar.isPending}
          onChange={(e) => cambiar.mutate({ asincrona: e.target.checked })} />
        También por escrito, entre sesiones
      </label>
      <p className="nota">Los jugadores tienen la crónica (hilos con tiradas), Quién es quién, el tiempo libre, las votaciones y las reglas.</p>
      <label className="casilla-linea">
        <input type="checkbox" checked={campana.ficha_secreta} disabled={cambiar.isPending}
          onChange={(e) => {
            const si = e.target.checked;
            if (!si && !confirm(`Los jugadores de ${campana.nombre} verán su ficha entera, con todo lo que no les has revelado. ¿Seguro?`)) return;
            cambiar.mutate({ secreta: si });
          }} />
        Ficha secreta
      </label>
      <p className="nota">
        {campana.ficha_secreta
          ? "Cada jugador ve de su ficha solo lo que le revelas con el ojo, también fuera de ella: el nombre de su personaje en la crónica, los bonificadores y totales de sus tiradas y las imágenes del trasfondo."
          : "Cada jugador ve su ficha entera, en cuanto la marcas como asignada."}
      </p>
      {cambiar.error && <p className="error">{cambiar.error.message}</p>}
    </section>
  );
}

/** Un PNJ del canal: cuál es (uno con ficha), quién es (lo ve el jugador) y si se ve. */
function FilaPnj({ canal, n, ocupados = [], alGuardar }: { canal: number; n?: Pnj; ocupados?: string[]; alGuardar: () => void }) {
  const fichas = usePnjsConFicha().filter((j) => !ocupados.includes(j.id));
  const [ficha, setFicha] = useState("");
  const nombre = n ? n.nombre : nombrePj(fichas.find((j) => j.id === ficha) ?? { nombre: "" });
  const [descripcion, setDescripcion] = useState(n?.descripcion ?? "");
  const [visible, setVisible] = useState(n?.visible ?? true);
  const guardar = useMutation({
    mutationFn: () => guardarPnj({ id: n?.id, canal_id: canal, nombre: nombre.trim(), descripcion: descripcion.trim() || null, visible, jugador_id: n ? undefined : ficha }),
    onSuccess: () => {
      if (!n) { setFicha(""); setDescripcion(""); setVisible(true); }
      alGuardar();
    },
  });
  const borrar = useMutation({ mutationFn: () => borrarPnj(n!.id), onSuccess: alGuardar });
  // Nuevo: solo los PNJ con ficha que aún no están en el canal.
  if (!n && !fichas.length) return <p className="nota">No quedan PNJ con ficha por añadir. Se crean como un jugador más y, en su página, se marcan como PNJ.</p>;
  return (
    <form className="pnj-fila" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) guardar.mutate(); }}>
      {n ? (
        <span className="pnj-nombre">{n.nombre}{!n.jugador_id && <span className="tenue-inline"> (sin ficha)</span>}</span>
      ) : (
        <select className="campo" aria-label="PNJ que añadir" value={ficha} onChange={(e) => setFicha(e.target.value)}>
          <option value="">— Añadir un PNJ con ficha —</option>
          {fichas.map((j) => <option key={j.id} value={j.id}>{nombrePj(j)}</option>)}
        </select>
      )}
      <input className="campo" maxLength={300} placeholder="Quién es, en una línea (lo ven los jugadores)" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      <div className="fila">
        <label className="casilla-linea"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Visible para los jugadores</label>
        <button className="boton chico" disabled={!nombre.trim() || guardar.isPending}>{n ? "Guardar" : "Añadir PNJ"}</button>
        {n && (
          <button type="button" className="boton chico secundario" disabled={borrar.isPending}
            onClick={() => confirm(`¿Borrar a ${n.nombre}? Los hilos donde sale no cambian.`) && borrar.mutate()}>
            Borrar
          </button>
        )}
      </div>
      {(guardar.error || borrar.error) && <p className="error">{(guardar.error ?? borrar.error)!.message}</p>}
    </form>
  );
}

/** Los PNJ de un canal: a quién pueden dirigirse los jugadores ahí (solo los visibles). */
function PnjsCanal({ canal }: { canal: number }) {
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const pnjs = useQuery({ queryKey: ["pnjs-master", canal], queryFn: () => pnjsMaster(canal), enabled: abierto });
  const refrescar = () => ["pnjs-master", "pnjs"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  return (
    <details className="pnjs-canal" onToggle={(e) => setAbierto((e.target as HTMLDetailsElement).open)}>
      <summary className="etiqueta">🎭 PNJ de este canal{pnjs.data ? ` (${pnjs.data.filter((n) => n.visible).length} visibles de ${pnjs.data.length})` : ""}</summary>
      <p className="nota">Los PNJ con ficha que pongas aquí (y estén visibles) salen a los jugadores en «Con quién» al escribir en este canal, para que digan a quién se dirigen.</p>
      {pnjs.data?.map((n) => <FilaPnj key={n.id} canal={canal} n={n} alGuardar={refrescar} />)}
      <FilaPnj canal={canal} ocupados={(pnjs.data ?? []).map((n) => n.jugador_id).filter((x): x is string => !!x)} alGuardar={refrescar} />
    </details>
  );
}

/** El fondo del canal en la crónica: una imagen que sube el máster (se reduce en el
    navegador y va a la base de datos). Sin él, sale el fondo general de la app. */
function FondoCanal({ c }: { c: Canal }) {
  const qc = useQueryClient();
  const imagen = useQuery({ queryKey: ["fondo-canal", c.id, c.fondo_v], queryFn: () => fondoCanal(c.id), enabled: !!c.fondo_v, staleTime: Infinity });
  const cambiar = useMutation({
    mutationFn: async (file: File | null) => (file ? ponerFondoCanal(c.id, (await reducirImagen(file)).datos) : quitarFondoCanal(c.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["canales"] }),
  });
  return (
    <div>
      <span className="etiqueta">Fondo en la crónica</span>
      <div className="fondo-canal">
        <span className="fondo-canal-muestra" style={imagen.data ? { backgroundImage: `url(${imagen.data})` } : undefined} />
        <label className="boton chico secundario">
          {cambiar.isPending ? "Subiendo…" : c.fondo_v ? "Cambiar" : "Poner imagen"}
          <input type="file" accept="image/*" hidden disabled={cambiar.isPending}
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) cambiar.mutate(file); }} />
        </label>
        {c.fondo_v
          ? <button type="button" className="boton chico secundario" disabled={cambiar.isPending} onClick={() => cambiar.mutate(null)}>Quitar</button>
          : <span className="nota">Sin imagen propia: sale la general.</span>}
      </div>
      {cambiar.error && <p className="error">{cambiar.error.message}</p>}
    </div>
  );
}

function FilaCanal({ campana, c }: { campana: string; c?: Canal }) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState(c?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(c?.descripcion ?? "");
  const [orden, setOrden] = useState(String(c?.orden ?? 0));
  const [activo, setActivo] = useState(c?.activo ?? true);
  const guardar = useMutation({
    mutationFn: () => guardarCanal({ id: c?.id, campana_id: campana, nombre: nombre.trim(), descripcion: descripcion.trim() || null, orden: Number(orden) || 0, activo }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["canales"] });
      if (!c) { setNombre(""); setDescripcion(""); }
    },
  });

  return (
    <div className="canal-bloque">
      <form className="canal-fila" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) guardar.mutate(); }}>
        <div className="rejilla-campos">
          <label><span className="etiqueta">Canal</span><input className="campo" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="General" /></label>
          <label><span className="etiqueta">Orden</span><input className="campo cifra" inputMode="numeric" value={orden} onChange={(e) => setOrden(e.target.value.replace(/[^0-9-]/g, ""))} /></label>
        </div>
        <input className="campo" maxLength={300} placeholder="Descripción (opcional)" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        <div className="fila">
          {c && <label className="casilla-linea"><input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} /> Abierto</label>}
          <button className="boton chico" disabled={!nombre.trim() || guardar.isPending}>{c ? "Guardar" : "Añadir canal"}</button>
        </div>
        {guardar.error && <p className="error">{guardar.error.message}</p>}
      </form>
      {c && <FondoCanal c={c} />}
      {c && <PnjsCanal canal={c.id} />}
    </div>
  );
}

function Canales({ campana }: { campana: string }) {
  const canales = useQuery({ queryKey: ["canales", campana], queryFn: () => listarCanales(campana) });
  return (
    <section className="pagina">
      <h2>Canales de la crónica</h2>
      <p className="nota">Cada canal es un lugar donde se escribe (la posada, el camino, el campamento…). Con uno solo, los jugadores no ven la lista.</p>
      {canales.data?.map((c) => <FilaCanal key={c.id} campana={campana} c={c} />)}
      <h3 className="subtitulo">Nuevo canal</h3>
      <FilaCanal campana={campana} />
    </section>
  );
}

function NuevoJugador({ campana, existentes }: { campana: Campana; existentes: Jugador[] }) {
  const qc = useQueryClient();
  // Colores libres dentro de la campaña; el id, en cambio, es único entre todas.
  const mios = existentes.filter((j) => j.campana_id === campana.id);
  const libre = COLORES.find((c) => !mios.some((j) => j.color?.toLowerCase() === c.toLowerCase())) ?? COLORES[0];
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState(libre);
  const [hecho, setHecho] = useState<string | null>(null);
  const crear = useMutation({
    mutationFn: () => crearJugador(nombre, color, campana.id, existentes),
    onSuccess: (j) => {
      setHecho(j.nombre);
      setNombre("");
      qc.invalidateQueries({ queryKey: ["jugadores"] });
    },
  });
  useEffect(() => setColor(libre), [libre]);

  return (
    <details className="pagina plegable">
      <summary>
        <h2>Añadir jugador</h2>
        <span className="tenue">{campana.nombre}</span>
      </summary>
      <form
        className="nuevo-jugador"
        onSubmit={(e) => {
          e.preventDefault();
          setHecho(null);
          if (nombre.trim()) crear.mutate();
        }}
      >
        <input className="campo" placeholder="Nombre del jugador (o del PNJ)" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <Colores valor={color} onCambio={setColor} />
        <button className="boton" disabled={!nombre.trim() || crear.isPending}>{crear.isPending ? "Añadiendo…" : "Añadir"}</button>
        {crear.error && <p className="error">{crear.error.message}</p>}
        {hecho && <p className="ok">{hecho} ya puede elegirse en la portada, dentro de {campana.nombre}. Si es un PNJ, márcalo en su página.</p>}
      </form>
    </details>
  );
}

export function MasterAjustes() {
  const { sesion, esMaster, comprobando } = useSesion();
  const campanas = useQuery({ queryKey: ["campanas"], queryFn: listarCampanas, enabled: esMaster });
  const todos = useQuery({ queryKey: ["jugadores"], queryFn: listarJugadores, enabled: esMaster });
  if (comprobando) return <main className="pantalla"><p className="tenue-claro">Comprobando…</p></main>;
  if (!sesion || !esMaster) return <Navigate to="/master" />;
  const campana = campanas.data?.find((c) => c.id === campanaMaster());
  // Una entrada por persona sin ninguna ficha activa (las guardadas de alguien de alta van en su página).
  const deBaja = (todos.data ?? []).filter((j, _i, xs) => j.campana_id === campana?.id && estaDeBaja(j, xs) && fichasDe(j, xs)[0]?.id === j.id);

  return (
    <main className="pantalla">
      <header className="cabecera">
        <Link to="/master" className="enlace-tenue">← Biombo</Link>
        <h1>Configuración</h1>
        <p className="sub">{campana?.nombre ?? "…"}: lo que se toca de vez en cuando.</p>
      </header>

      {!campana && <p className="tenue-claro">{campanas.error?.message ?? "Cargando…"}</p>}
      {campana && (
        <>
          <ComoSeJuega campana={campana} />
          <Avisos master />
          {campana.asincrona && <Canales campana={campana.id} />}

          <h2 className="reglas-campo-titulo">Jugadores</h2>
          {todos.data && <NuevoJugador campana={campana} existentes={todos.data} />}
          <details className="pagina plegable">
            <summary>
              <h2>De baja</h2>
              <span className="tenue">{deBaja.length}</span>
            </summary>
            {deBaja.length === 0 ? (
              <p className="nota">Nadie. Para dar de baja a alguien, entra en su página desde el biombo.</p>
            ) : (
              <>
                <p className="nota">No aparecen en la portada ni pueden usar la app. Sus datos se conservan: entra para darles de alta otra vez.</p>
                {deBaja.map((j) => (
                  <p key={j.id} className="fila">
                    <span>{j.nombre}{fichasDe(j, todos.data ?? []).length > 1 && <span className="tenue-inline"> · {fichasDe(j, todos.data ?? []).length} fichas</span>}</span>
                    <Link to="/master/$jugadorId" params={{ jugadorId: j.id }} className="boton chico secundario">Abrir</Link>
                  </p>
                ))}
              </>
            )}
          </details>
        </>
      )}
    </main>
  );
}
