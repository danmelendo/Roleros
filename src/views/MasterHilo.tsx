import { Fragment, lazy, Suspense, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useParams } from "@tanstack/react-router";
import {
  borrarPublicacion,
  contestarPublicacion,
  crearVotacion,
  adjuntarImagenMaster,
  type ImagenNueva,
  continuarHilo,
  fichaCompleta,
  hiloMaster,
  implicar,
  inventarioDe,
  pedirTirada,
  resolverPublicacion,
  type EfectoPedido,
  nombrePj,
  pjYJugador,
  type Jugador,
  type ObjetoDado,
  type Publicacion,
} from "../lib/api";
import { RESULTADOS, type Resultado } from "../lib/cronica";
import { campanaMaster } from "../lib/campana";
import { usePersonajesMaster } from "../lib/usarCampana";
import { oro } from "../lib/formato";
import { useSesion } from "../lib/sesion";
import { opcionesTirada, sugerir } from "../lib/tiradas";
import { ElegirTirada, extraNum, sinTirada, type Eleccion } from "../components/ElegirTirada";
import { TarjetaPublicacion } from "../components/Publicacion";
import { CampoTexto } from "../components/TextoDiscord";
import { ElegirImagenes, SOLO_IMAGEN } from "../components/Imagenes";
import { useCanales } from "./Cronica";
import { QuienHabla } from "../components/QuienHabla";
import { useVerUltima } from "../lib/verUltima";
import { EsperaMaster } from "../components/Espera";
import { EscenaMaster } from "../components/EscenaHilo";
import { SaltarAlFinal } from "../components/FilaHilo";
import { ultimaRespuesta } from "./HiloJugador";
import { aNueva, CamposVotacion, useVotacionesMaster, VotacionesCtx, votacionLista, votacionVacia, type CamposVot } from "../components/Votacion";
import { usePedirFondo } from "../lib/fondo";

// El catálogo del Manual básico se descarga solo al abrirlo.
const SelectorEquipo = lazy(() => import("../components/Asistente").then((m) => ({ default: m.SelectorEquipo })));

/* Un hilo desde el biombo: todo en orden y, debajo, lo que el máster puede
   hacer con él. Decide el máster: pide tiradas (a uno o a varios), contesta,
   continúa (resultado y efectos sin cerrar), resuelve (cierra) o lo da por
   visto. También mete a más jugadores en el hilo. */

/** Todo lo que cambia al tocar un hilo. */
export const refrescarMaster = (qc: ReturnType<typeof useQueryClient>) =>
  ["cronica-master", "pendientes-cronica", "resumen-master", "jugadores", "inventario", "hilo-master", "espera-hilo", "ritmo"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

const nombreDe = (js: Jugador[], id: string) => { const j = js.find((x) => x.id === id); return j ? nombrePj(j) : id; };

/** Las filas leídas de la tabla no traen color ni nombres (la RPC del jugador sí). */
export const decorar = (p: Publicacion, js: Jugador[]): Publicacion => ({
  ...p,
  color: js.find((j) => j.id === p.jugador_id)?.color ?? null,
  destinatario_nombre: p.destinatario ? nombreDe(js, p.destinatario) : null,
  para_nombre: p.para ? nombreDe(js, p.para) : null,
  con_quien: [
    ...(p.con?.length ? p.con : p.destinatario ? [p.destinatario] : []).map((id) => ({ id, nombre: nombreDe(js, id) })),
    ...(p.con_pnj ?? []).map((nombre) => ({ id: null, nombre, pnj: true })),
  ],
  responde_a_autor: null,
  responde_a_texto: null,
});

type Parte = { oro: string; objetos: ObjetoDado[]; traspasos: Record<number, number> };
const parteVacia = (): Parte => ({ oro: "", objetos: [], traspasos: {} });

/** Lo que gana (o pierde) un participante: oro, objetos de fuera y objetos de los demás. */
function EfectosDe({ quien, otros, parte, cambiar }: { quien: Jugador; otros: Jugador[]; parte: Parte; cambiar: (p: Parte) => void }) {
  const setObj = (i: number, c: Partial<ObjetoDado>) => cambiar({ ...parte, objetos: parte.objetos.map((o, j) => (j === i ? { ...o, ...c } : o)) });
  return (
    <fieldset className="efectos-parte">
      <legend className="quien" style={{ color: quien.color ?? undefined }}>{nombrePj(quien)}</legend>
      <div className="efectos-form">
        <label className="oro-delta">
          <span className="etiqueta">Oro en po (+/−)</span>
          <input className="campo cifra" inputMode="decimal" placeholder="−15" title="En po: 1,5 = 1 po y 5 pp; 0,03 = 3 pc" value={parte.oro} onChange={(e) => cambiar({ ...parte, oro: e.target.value })} />
        </label>
        <span className="nota">Tiene {oro(quien.oro)}</span>
      </div>
      {parte.objetos.map((o, i) => (
        <div key={i} className="item-cabeza">
          {/* Del catálogo (con su nombre inglés). Al escribir encima, deja de serlo. */}
          {o.ingles && <span className="del-manual" title={`Del Manual básico (${o.ingles})`}>📖</span>}
          <input className="campo" placeholder="Objeto que recibe" value={o.item} onChange={(e) => setObj(i, { item: e.target.value, ingles: undefined, notas: undefined })} />
          <input className="campo cifra total" type="number" min={1} value={o.cantidad} onChange={(e) => setObj(i, { cantidad: Math.max(1, Number(e.target.value) || 1) })} />
          <button type="button" className="quitar" title="Quitar" onClick={() => cambiar({ ...parte, objetos: parte.objetos.filter((_, j) => j !== i) })}>×</button>
        </div>
      ))}
      <button type="button" className="boton chico secundario" onClick={() => cambiar({ ...parte, objetos: [...parte.objetos, { item: "", cantidad: 1 }] })}>
        + Objeto nuevo
      </button>
      <details className="traspasos">
        <summary className="etiqueta">📖 Del Manual básico (arma, armadura, objeto maravilloso, poción…)</summary>
        <Suspense fallback={<p className="nota">Cargando…</p>}>
          <SelectorEquipo
            recompensa
            pequeno={false}
            oro={quien.oro}
            ocupado={false}
            onAnadir={(e) => cambiar({ ...parte, objetos: [...parte.objetos, { item: e.nombre, cantidad: e.cantidad, notas: e.notas || undefined, ingles: e.ingles }] })}
          />
        </Suspense>
      </details>
      {otros.map((o) => <Traspasos key={o.id} de={o} parte={parte} cambiar={cambiar} />)}
    </fieldset>
  );
}

/** Lo que recibe del equipo de otro participante (trueque, préstamo…). */
function Traspasos({ de, parte, cambiar }: { de: Jugador; parte: Parte; cambiar: (p: Parte) => void }) {
  const inv = useQuery({ queryKey: ["inventario", de.id], queryFn: () => inventarioDe(de.id) });
  const visibles = (inv.data ?? []).filter((it) => it.visible);
  if (!visibles.length) return null;
  return (
    <details className="traspasos">
      <summary className="etiqueta">Recibe del equipo de {nombrePj(de)}</summary>
      {visibles.map((it) => (
        <label key={it.id} className="traspaso">
          <span>{it.item}{it.cantidad > 1 && <span className="tenue-inline"> (tiene {it.cantidad})</span>}</span>
          <input
            className="campo cifra total"
            type="number"
            min={0}
            max={it.cantidad}
            value={parte.traspasos[it.id] ?? 0}
            onChange={(e) => cambiar({ ...parte, traspasos: { ...parte.traspasos, [it.id]: Math.max(0, Math.min(it.cantidad, Number(e.target.value) || 0)) } })}
          />
        </label>
      ))}
    </details>
  );
}

/** Pedir una tirada a uno o a varios (prueba de grupo). Cada uno tira con su ficha. */
function PedirTirada({ raiz, jugadores, participantes, alCerrar }: { raiz: Publicacion; jugadores: Jugador[]; participantes: string[]; alCerrar: () => void }) {
  const qc = useQueryClient();
  const activos = jugadores.filter((j) => j.activo && !j.pnj);
  const [paras, setParas] = useState<string[]>(() => (raiz.jugador_id ? [raiz.jugador_id] : participantes.slice(0, 1)));
  // Los bonificadores que se enseñan son los del primero elegido; cada uno tira con los suyos.
  const primero = paras[0] ?? "";
  const ficha = useQuery({ queryKey: ["ficha-completa", primero], queryFn: () => fichaCompleta(primero), enabled: !!primero });
  const opciones = useMemo(() => opcionesTirada(ficha.data?.datos), [ficha.data]);
  const [eleccion, setEleccion] = useState<Eleccion>(sinTirada);
  const [cd, setCd] = useState("");
  const [cdVisible, setCdVisible] = useState(false);
  const [texto, setTexto] = useState("");
  const [fallos, setFallos] = useState<string[]>([]);
  const pedir = useMutation({
    mutationFn: async () => {
      const mal: string[] = [];
      for (const para of paras) {
        try {
          await pedirTirada(raiz.id, para, eleccion.que, eleccion.modo, extraNum(eleccion), cd.trim() === "" ? null : Math.min(100, Number(cd)), cdVisible, texto.trim());
        } catch (e) {
          mal.push(`${nombreDe(jugadores, para)}: ${e instanceof Error ? e.message : e}`);
        }
      }
      return mal;
    },
    onSuccess: (mal) => {
      refrescarMaster(qc);
      setFallos(mal);
      if (!mal.length) alCerrar();
    },
  });
  const alternar = (id: string, si: boolean) => setParas((ps) => (si ? [...ps, id] : ps.filter((x) => x !== id)));
  return (
    <div className="form-master">
      <span className="etiqueta">Quién tira {paras.length > 1 && "(prueba de grupo: cada uno con su ficha)"}</span>
      <div className="paras">
        {activos.map((j) => (
          <label key={j.id} className="casilla-linea">
            <input type="checkbox" checked={paras.includes(j.id)} onChange={(e) => alternar(j.id, e.target.checked)} />
            {pjYJugador(j)}
            {!participantes.includes(j.id) && <span className="tenue-inline">{raiz.privado ? " (no ve la conversación: solo su tirada)" : " (no participa)"}</span>}
          </label>
        ))}
      </div>
      <ElegirTirada opciones={opciones} valor={eleccion} cambiar={setEleccion} obligatoria nota="lo tira cada jugador cuando le llegue" />
      <div className="escribir-fila">
        <label>
          <span className="etiqueta">CD</span>
          <input className="campo cifra" inputMode="numeric" placeholder="—" value={cd} onChange={(e) => setCd(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="casilla-linea">
          <input type="checkbox" checked={cdVisible} onChange={(e) => setCdVisible(e.target.checked)} /> Enseñar la CD
        </label>
      </div>
      <input className="campo" maxLength={300} placeholder="Para qué (p. ej. «Tira Sigilo para colaros sin que os vean»)" value={texto} onChange={(e) => setTexto(e.target.value)} />
      <div className="fila">
        <button type="button" className="boton chico secundario" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="boton chico" disabled={!eleccion.que || !paras.length || pedir.isPending} onClick={() => pedir.mutate()}>
          {pedir.isPending ? "Pidiendo…" : paras.length > 1 ? `Pedir a ${paras.length}` : "Pedir la tirada"}
        </button>
      </div>
      {fallos.map((f) => <p key={f} className="error">{f}</p>)}
      {pedir.error && <p className="error">{pedir.error.message}</p>}
    </div>
  );
}

/** Contestar sin cerrar: el máster (o un PNJ) responde y el hilo sigue. */
function Contestar({ raiz, alCerrar }: { raiz: Publicacion; alCerrar: () => void }) {
  const qc = useQueryClient();
  const [pnj, setPnj] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [imagenes, setImagenes] = useState<ImagenNueva[]>([]);
  const enviar = useMutation({
    mutationFn: async () => {
      const id = await contestarPublicacion(raiz.id, texto.trim() || SOLO_IMAGEN, "Narrador", pnj);
      for (const im of imagenes) await adjuntarImagenMaster(id, im);
    },
    onSuccess: alCerrar,
    onSettled: () => refrescarMaster(qc),
  });
  const falta = !texto.trim() && !imagenes.length;
  return (
    <div className="form-master">
      <QuienHabla valor={pnj} cambiar={setPnj} etiqueta="Quién contesta" />
      <CampoTexto placeholder="Lo que pasa (el hilo sigue abierto)" valor={texto} cambiar={setTexto} />
      <ElegirImagenes valor={imagenes} cambiar={setImagenes} />
      <div className="fila">
        <button type="button" className="boton chico secundario" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="boton chico" disabled={falta || enviar.isPending} onClick={() => enviar.mutate()}>Contestar</button>
      </div>
      {enviar.error && <p className="error">{enviar.error.message}</p>}
    </div>
  );
}

/** Una votación dentro del hilo: una narración con la pregunta y las opciones. */
function VotacionEnHilo({ raiz, jugadores, participantes, alCerrar }: { raiz: Publicacion; jugadores: Jugador[]; participantes: string[]; alCerrar: () => void }) {
  const qc = useQueryClient();
  const [intro, setIntro] = useState("");
  const [c, setC] = useState<CamposVot>(votacionVacia);
  // En un hilo privado solo pueden votar los que lo ven.
  const pjs = jugadores.filter((j) => j.activo && !j.pnj && (!raiz.privado || participantes.includes(j.id)));
  const crear = useMutation({
    mutationFn: () => crearVotacion(null, raiz.id, aNueva(c, intro)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["votaciones-master"] }); qc.invalidateQueries({ queryKey: ["votaciones-abiertas"] }); alCerrar(); },
    onSettled: () => refrescarMaster(qc),
  });
  return (
    <div className="form-master">
      <CampoTexto placeholder="Lo que pasa antes de votar (opcional)" valor={intro} cambiar={setIntro} rows={3} maxLength={2000} />
      <CamposVotacion valor={c} cambiar={setC} pjs={pjs} notaVotantes={raiz.privado ? "ninguno marcado: los del hilo" : "ninguno marcado: todos"} />
      <div className="fila">
        <button type="button" className="boton chico secundario" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="boton chico" disabled={!votacionLista(c) || crear.isPending} onClick={() => crear.mutate()}>
          {crear.isPending ? "Abriendo…" : "Abrir la votación"}
        </button>
      </div>
      {crear.error && <p className="error">{crear.error.message}</p>}
    </div>
  );
}

/** Resultado, respuesta y efectos (oro, objetos, traspasos) para los participantes.
    «Continuar» lo deja en el hilo y sigue abierto; «Resolver» lo cierra (pide confirmación). */
function Resultado_({ raiz, respuestas, jugadores, participantes, alCerrar, tirada }: {
  raiz: Publicacion; respuestas: Publicacion[]; jugadores: Jugador[]; participantes: string[]; alCerrar: () => void;
  tirada?: Publicacion; // abierto desde el botón de una tirada: esa es la de referencia
}) {
  const qc = useQueryClient();
  const gente = participantes.map((id) => jugadores.find((j) => j.id === id)).filter((j): j is Jugador => !!j);
  // La tirada elegida o, si no, la última hecha en el hilo: con la CD, sugiere el resultado.
  const ref = tirada ?? [...respuestas].reverse().find((h) => h.tipo === "peticion" && h.tirada !== null);
  const [cd, setCd] = useState(ref?.cd != null ? String(ref.cd) : "");
  const cdNum = cd.trim() === "" ? null : Math.max(0, Math.min(100, Number(cd)));
  const [resultado, setResultado] = useState<Resultado | "">(() => (ref ? sugerir(ref.tirada, ref.cd, ref.que, ref.dado, ref.modo) ?? "" : ""));
  const ponerCd = (v: string) => {
    setCd(v);
    const s = ref ? sugerir(ref.tirada, v.trim() === "" ? null : Number(v), ref.que, ref.dado, ref.modo) : null;
    if (s) setResultado(s);
  };
  const [respuesta, setRespuesta] = useState("");
  const [partes, setPartes] = useState<Record<string, Parte>>({});
  const parte = (id: string) => partes[id] ?? parteVacia();
  const efectos = (): EfectoPedido[] =>
    gente.map((j) => {
      const x = parte(j.id);
      return {
        jugador: j.id,
        oro: Number(x.oro.replace(",", ".")) || 0,
        objetos: x.objetos.filter((o) => o.item.trim()),
        traspasos: Object.entries(x.traspasos).filter(([, n]) => n > 0).map(([id, n]) => ({ inventario_id: Number(id), cantidad: n })),
      };
    }).filter((e) => e.oro || e.objetos?.length || e.traspasos?.length);

  const hecho = () => {
    refrescarMaster(qc);
    alCerrar();
  };
  const continuar = useMutation({ mutationFn: () => continuarHilo(raiz.id, resultado || null, respuesta, efectos()), onSuccess: hecho });
  const resolver = useMutation({ mutationFn: () => resolverPublicacion(raiz.id, "resuelta", resultado || null, respuesta, efectos(), ref ? cdNum : null), onSuccess: hecho });
  const ocupado = continuar.isPending || resolver.isPending;

  return (
    <div className="form-master">
      {ref && <p className="nota">{tirada ? "Tirada" : "Última tirada"}: {ref.para_nombre} · {ref.habilidad} = <b>{ref.tirada}</b>{ref.modo === "d20" && ref.dado === 20 && " (20 natural)"}{ref.modo === "d20" && ref.dado === 1 && " (1 natural)"}</p>}
      <div className="escribir-fila">
        {ref && (
          <label>
            <span className="etiqueta">CD</span>
            <input className="campo cifra" inputMode="numeric" placeholder="—" value={cd} onChange={(e) => ponerCd(e.target.value.replace(/\D/g, ""))} />
          </label>
        )}
        <label>
          <span className="etiqueta">Resultado</span>
          <select className="campo" value={resultado} onChange={(e) => setResultado(e.target.value as Resultado | "")}>
            <option value="">—</option>
            {RESULTADOS.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
          </select>
        </label>
      </div>
      <CampoTexto placeholder="Qué pasa (lo verán en la crónica)" valor={respuesta} cambiar={setRespuesta} />
      {gente.map((j) => (
        <EfectosDe key={j.id} quien={j} otros={gente.filter((o) => o.id !== j.id)} parte={parte(j.id)} cambiar={(x) => setPartes((ps) => ({ ...ps, [j.id]: x }))} />
      ))}
      {!gente.length && <p className="nota">Nadie del hilo tiene jugador asignado: solo se puede contestar.</p>}
      <div className="fila acciones-pie">
        <button type="button" className="boton chico secundario" onClick={alCerrar}>Cancelar</button>
        <div className="fila">
          <button type="button" className="boton chico secundario" disabled={ocupado} title="Aplica esto y el hilo sigue abierto" onClick={() => continuar.mutate()}>
            Continuar
          </button>
          <button
            type="button"
            className="boton chico"
            disabled={ocupado}
            title="Aplica esto y cierra el hilo"
            onClick={() => confirm("¿Resolver y cerrar el hilo? Después nadie podrá responder en él.") && resolver.mutate()}
          >
            Resolver
          </button>
        </div>
      </div>
      {(continuar.error ?? resolver.error) && <p className="error">{(continuar.error ?? resolver.error)!.message}</p>}
    </div>
  );
}

/** Meter o sacar jugadores del hilo (escena de grupo; que vean uno privado). */
function Implicados({ raiz, jugadores, participantes }: { raiz: Publicacion; jugadores: Jugador[]; participantes: string[] }) {
  const qc = useQueryClient();
  const [nuevo, setNuevo] = useState("");
  const cambiar = useMutation({ mutationFn: ({ id, si }: { id: string; si: boolean }) => implicar(raiz.id, id, si), onSuccess: () => refrescarMaster(qc) });
  const fuera = jugadores.filter((j) => j.activo && !participantes.includes(j.id));
  return (
    <div className="implicados">
      <span className="etiqueta">En el hilo:</span>
      {participantes.map((id) => {
        const j = jugadores.find((x) => x.id === id);
        const quitable = (raiz.implicados ?? []).includes(id);
        return (
          <span key={id} className="chip">
            {j ? nombrePj(j) : id}
            {quitable && <button type="button" className="quitar" title="Sacar del hilo" onClick={() => cambiar.mutate({ id, si: false })}>×</button>}
          </span>
        );
      })}
      {fuera.length > 0 && (
        <>
          <select className="campo" style={{ width: "auto" }} value={nuevo} onChange={(e) => setNuevo(e.target.value)} aria-label="Meter a alguien en el hilo">
            <option value="">+ Meter a…</option>
            {fuera.map((j) => <option key={j.id} value={j.id}>{pjYJugador(j)}</option>)}
          </select>
          {nuevo && <button type="button" className="boton chico secundario" onClick={() => { cambiar.mutate({ id: nuevo, si: true }); setNuevo(""); }}>Meter</button>}
        </>
      )}
      {cambiar.error && <p className="error">{cambiar.error.message}</p>}
    </div>
  );
}

export function MasterHilo() {
  const { hiloId } = useParams({ from: "/master/cronica/$hiloId" });
  const { sesion, esMaster, comprobando } = useSesion();
  const qc = useQueryClient();
  const raizId = Number(hiloId);
  const datos = useQuery({ queryKey: ["hilo-master", raizId], queryFn: () => hiloMaster(raizId), enabled: esMaster, refetchInterval: 8_000, staleTime: 0 });
  // Al entrar, desde la última respuesta: lo de contestar queda justo debajo.
  const respuestasRef = useVerUltima(raizId, !!datos.data);
  const verVotacion = useVotacionesMaster(raizId, esMaster);
  const jugadores = usePersonajesMaster(esMaster);
  const { activos } = useCanales(campanaMaster());
  const canal = activos.find((c) => c.id === datos.data?.raiz.canal_id);
  usePedirFondo(canal);
  const [modo, setModo] = useState<null | "tirada" | "contestar" | "resultado" | "votacion">(null);
  // «Resultado» abierto desde una tirada concreta: el formulario sale debajo de ella.
  const [deTirada, setDeTirada] = useState<number | null>(null);
  const fin = useRef<HTMLDivElement>(null);
  const vista = useMutation({ mutationFn: () => resolverPublicacion(raizId, "vista", null, "", [], null), onSuccess: () => refrescarMaster(qc) });
  const borrar = useMutation({ mutationFn: (id: number) => borrarPublicacion(id), onSuccess: () => refrescarMaster(qc) });

  if (comprobando) return <main className="pantalla"><p className="tenue-claro">Comprobando…</p></main>;
  if (!sesion || !esMaster) return <Navigate to="/master" />;

  const volver = <Link to="/master/cronica" className="enlace-tenue">← Crónica{canal ? ` · #${canal.nombre}` : ""}</Link>;
  if (!datos.data) return <main className="pantalla">{volver}<p className="tenue-claro">{datos.error?.message ?? "Cargando…"}</p></main>;

  const js = jugadores.data ?? [];
  const { raiz, respuestas } = datos.data;
  const participantes = (raiz.participantes ?? []).map((x) => x.id);
  const abierto = raiz.estado === "libre" || raiz.estado === "pendiente" || raiz.estado === "espera";
  const cerrar = () => { setModo(null); setDeTirada(null); };
  // Las tiradas hechas después del último resultado llevan su botón «Resultado», a la vista.
  const ultimoResultado = respuestas.reduce((n, p, i) => (p.resultado ? i : n), -1);
  const conBoton = (p: Publicacion, i: number) => abierto && p.tipo === "peticion" && p.tirada !== null && i > ultimoResultado && deTirada === null;
  const borrarUna = (p: Publicacion, i = -1) => (
    <div className="pub-pie fila">
      {conBoton(p, i) && (
        <button type="button" className="boton chico" onClick={() => { setModo(null); setDeTirada(p.id); }}>Resultado</button>
      )}
      <button className="quitar derecha" title="Borrar" disabled={borrar.isPending}
        onClick={() => confirm(p.id === raiz.id ? "¿Borrar el hilo entero?" : "¿Borrar esta respuesta?") && borrar.mutate(p.id)}>×</button>
    </div>
  );

  return (
    <VotacionesCtx.Provider value={verVotacion}>
    <main className="pantalla">
      <header className="cabecera">
        {volver}
        <h1>Hilo</h1>
        <p className="sub">
          {participantes.length > 1 ? "👥 De grupo" : "👤 Individual"}
          {raiz.privado && " · privado"}
          {raiz.estado === "pendiente" && " · te toca"}
          {raiz.estado === "espera" && " · esperando tiradas"}
          {!abierto && " · cerrado"}
        </p>
      </header>

      <Implicados raiz={raiz} jugadores={js} participantes={participantes} />
      <EscenaMaster raiz={raiz.id} presentes={participantes.map((id) => { const j = js.find((x) => x.id === id); return j ? nombrePj(j) : id; })} />
      <TarjetaPublicacion p={decorar(raiz, js)} enHilo pie={borrarUna(raiz)} />
      {respuestas.length > 0 && (
        <div ref={respuestasRef} className="hilo-respuestas">
          {respuestas.map((p, i) => (
            <Fragment key={p.id}>
              <TarjetaPublicacion p={decorar(p, js)} enHilo pie={borrarUna(p, i)} />
              {abierto && deTirada === p.id && (
                <section className="pagina resultado-tirada">
                  <Resultado_ raiz={raiz} respuestas={respuestas} jugadores={js} participantes={participantes} alCerrar={cerrar} tirada={decorar(p, js)} />
                </section>
              )}
            </Fragment>
          ))}
        </div>
      )}

      <div ref={fin} />
      {abierto && <EsperaMaster raiz={raiz.id} alCambiar={() => refrescarMaster(qc)} />}

      {abierto && deTirada === null && (
        <section className="pagina">
          {modo === "tirada" && <PedirTirada raiz={raiz} jugadores={js} participantes={participantes} alCerrar={cerrar} />}
          {modo === "contestar" && <Contestar raiz={raiz} alCerrar={cerrar} />}
          {modo === "votacion" && <VotacionEnHilo raiz={raiz} jugadores={js} participantes={participantes} alCerrar={cerrar} />}
          {modo === "resultado" && <Resultado_ raiz={raiz} respuestas={respuestas} jugadores={js} participantes={participantes} alCerrar={cerrar} />}
          {modo === null && (
            <div className="acciones-master">
              <button className="boton chico" onClick={() => setModo("tirada")}>🎲 Pedir tirada</button>
              <button className="boton chico secundario" onClick={() => setModo("contestar")}>Contestar</button>
              <button className="boton chico secundario" onClick={() => setModo("votacion")}>🗳️ Votación</button>
              <button className="boton chico secundario" onClick={() => setModo("resultado")}>Resultado…</button>
              <button className="boton chico secundario" disabled={vista.isPending} title="Cerrar sin sello ni mensaje"
                onClick={() => confirm("¿Cerrar el hilo sin más?") && vista.mutate()}>Sin más</button>
            </div>
          )}
          {(vista.error ?? borrar.error) && <p className="error">{(vista.error ?? borrar.error)!.message}</p>}
        </section>
      )}
      <SaltarAlFinal fin={fin} ultima={ultimaRespuesta} />
    </main>
    </VotacionesCtx.Provider>
  );
}
