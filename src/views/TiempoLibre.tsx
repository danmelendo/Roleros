import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import {
  abandonarProyecto, cambiarProyecto, crearProyecto, fichaRevelada, miTiempoLibre, ponerSemana, quitarSemana, reglasJugador,
  type Actividad, type DatosProyecto, type DatosSemana, type Periodo, type Proyecto, type Semana,
} from "../lib/api";
import { haceCuanto, oro, oroConSigno } from "../lib/formato";
import { nubeConfigurada } from "../lib/supabase";
import { opcionesTirada, signo, type OpcionTirada } from "../lib/tiradas";
import { useCampanaDe } from "../lib/usarCampana";
import {
  ACTIVIDADES, ESTADO_PROYECTO, actividad, baseDe, cdEfectiva, cifra, estimar, lineaTirada, materialesDe, objetivo, unidad,
} from "../lib/tiempo";
import { TextoDiscord } from "../components/TextoDiscord";

/* Tiempo libre (/j/<id>/tiempo): el periodo que ha abierto el máster, una
   tarjeta por semana (qué hace el PJ y, ya resuelta, qué salió) y los
   proyectos de fabricación, que siguen de un tiempo libre a otro. */

/** vale: se puede elegir. Con la ficha secreta, también lo que el jugador no tiene revelado
    (no sabe su bonificador; el servidor tira con la ficha de verdad). */
type Hab = OpcionTirada & { base: string } & { vale: boolean };
const textoBono = (h: Hab) => (h.bono !== null ? signo(h.bono) : h.vale ? "" : "(sin rangos)");
type Ctx = { jugadorId: string; periodo: Periodo; proyectos: Proyecto[]; habs: Hab[]; abrirNuevo: (t: Proyecto["tipo"]) => void };

/** «1.500» o «2,5» (y «2.5», si lleva uno o dos decimales). */
export const numero = (t: string) => {
  const s = t.trim();
  if (s.includes(",")) return Number(s.replace(/\./g, "").replace(",", "."));
  return /^\d+\.\d{1,2}$/.test(s) ? Number(s) : Number(s.replace(/\./g, ""));
};
const datosDe = (s: Semana): DatosSemana => ({ actividad: s.actividad, detalle: s.detalle, proyecto: s.proyecto_id, que: s.que, modo: s.modo });
const ESTADO_SEMANA: Record<Semana["estado"], [string, string]> = {
  pendiente: ["La verá el máster", "pendiente"],
  devuelta: ["Devuelta", "rechazada"],
  resuelta: ["✓ Resuelta", "resuelta"],
  anulada: ["Sin resolver", "pendiente"],
};

/** Enlace a un apartado de las reglas, por su título (si el jugador lo tiene). */
function EnlaceRegla({ jugadorId, titulo, children }: { jugadorId: string; titulo: string; children: React.ReactNode }) {
  const reglas = useQuery({ queryKey: ["reglas", jugadorId], queryFn: () => reglasJugador(jugadorId), enabled: nubeConfigurada, staleTime: 300_000 });
  const r = reglas.data?.find((x) => x.titulo === titulo);
  if (!r) return null;
  return <Link to="/j/$jugadorId/reglas/$reglaId" params={{ jugadorId, reglaId: String(r.id) }} className="tl-regla">{children}</Link>;
}

export function TiempoLibre() {
  const { jugadorId } = useParams({ strict: false }) as { jugadorId: string };
  const datos = useQuery({ queryKey: ["tiempo-libre", jugadorId], queryFn: () => miTiempoLibre(jugadorId), enabled: nubeConfigurada, refetchInterval: 60_000 });
  const ficha = useQuery({ queryKey: ["ficha", jugadorId], queryFn: () => fichaRevelada(jugadorId), enabled: nubeConfigurada });
  const secreta = !!useCampanaDe(jugadorId).campana?.ficha_secreta;
  const habs: Hab[] = useMemo(
    () => opcionesTirada(ficha.data).filter((o) => o.grupo === "Habilidades").map((o) => ({ ...o, base: baseDe(ficha.data, o.que), vale: o.bono !== null || secreta })),
    [ficha.data, secreta],
  );
  const [nuevo, setNuevo] = useState<Proyecto["tipo"] | null>(null);
  const abrirNuevo = (t: Proyecto["tipo"]) => {
    setNuevo(t);
    requestAnimationFrame(() => document.getElementById("proyectos")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  if (!datos.data) return <p className="tenue-claro">{datos.error?.message ?? "Cargando…"}</p>;
  const { periodo, semanas, proyectos, oro: bolsa } = datos.data;
  const numeros = periodo ? Array.from({ length: periodo.semanas }, (_, i) => i + 1) : [];
  const libres = numeros.filter((n) => !semanas.some((s) => s.semana === n));

  return (
    <>
      {periodo ? (
        <section className="pagina tl-periodo">
          <h2>🕯️ {periodo.titulo}</h2>
          <p className="etiqueta">
            {periodo.semanas} {periodo.semanas === 1 ? "semana" : "semanas"}
            {periodo.abierto ? ` · abierto ${haceCuanto(periodo.created_at)}` : ` · cerrado ${haceCuanto(periodo.cerrado_at ?? periodo.created_at)}`}
            {` · en la bolsa: ${oro(bolsa)}`}
          </p>
          {periodo.nota && <TextoDiscord texto={periodo.nota} />}
          {periodo.abierto && (
            <p className="nota">
              {libres.length
                ? `Elige qué hace tu personaje cada semana (te ${libres.length === 1 ? "queda 1 por repartir" : `quedan ${libres.length} por repartir`}). `
                : "Ya lo tienes todo repartido. "}
              Hasta que el máster la apruebe, cada semana se puede cambiar. Los dados los tira la app cuando la aprueba.
            </p>
          )}
        </section>
      ) : (
        <section className="pagina">
          <h2>🕯️ Tiempo libre</h2>
          <p className="nota">Ahora no hay tiempo libre abierto. Cuando el máster abra uno, entre misión y misión, aquí repartirás las semanas: fabricar, trabajar, investigar, descansar…</p>
        </section>
      )}

      {periodo && numeros.map((n) => {
        const s = semanas.find((x) => x.semana === n);
        return (
          <SemanaJugador key={`${n}-${s?.updated_at ?? ""}`} n={n} s={s} libres={libres.filter((m) => m > n)}
            ctx={{ jugadorId, periodo, proyectos, habs, abrirNuevo }} />
        );
      })}

      <Proyectos jugadorId={jugadorId} proyectos={proyectos} habs={habs} nuevo={nuevo} setNuevo={setNuevo} />
    </>
  );
}

/* ------------------------------------------------------------- semanas -- */

function SemanaJugador({ n, s, libres, ctx }: { n: number; s?: Semana; libres: number[]; ctx: Ctx }) {
  const { jugadorId, periodo, proyectos } = ctx;
  const qc = useQueryClient();
  const editable = periodo.abierto && (!s || s.estado === "pendiente" || s.estado === "devuelta");
  const [editando, setEditando] = useState(false);
  const refrescar = () => qc.invalidateQueries({ queryKey: ["tiempo-libre", jugadorId] });
  const quitar = useMutation({ mutationFn: () => quitarSemana(jugadorId, periodo.id, n), onSuccess: refrescar });
  const copiar = useMutation({
    mutationFn: async () => { for (const m of libres) await ponerSemana(jugadorId, periodo.id, m, datosDe(s!)); },
    onSettled: refrescar,
  });
  const p = s?.proyecto_id ? proyectos.find((x) => x.id === s.proyecto_id) : undefined;
  const a = s ? actividad(s.actividad) : null;
  const info = s?.que_info ?? p?.que_info ?? null;
  const [estado, clase] = s ? ESTADO_SEMANA[s.estado] : ["Sin repartir", "pendiente"];

  return (
    <section className={`pagina tl-semana ${s?.estado ?? "libre"}`}>
      <div className="fila tl-semana-cabeza">
        <h3>Semana {n}</h3>
        <span className={`sello ${clase}`}>{estado}</span>
      </div>

      {editando ? (
        <FormSemana n={n} s={s} ctx={ctx} cerrar={() => setEditando(false)} />
      ) : !s ? (
        periodo.abierto ? (
          <button type="button" className="boton chico secundario" onClick={() => setEditando(true)}>Elegir qué hace</button>
        ) : (
          <p className="hueco">No la repartiste.</p>
        )
      ) : (
        <>
          <p className="tl-que">
            <span aria-hidden="true">{a!.icono}</span> <b>{a!.nombre}</b>
            {p && <>: {p.nombre}{p.cantidad > 1 ? ` ×${p.cantidad}` : ""}</>}
            {info && s.estado !== "resuelta" && <span className="tenue-inline"> · {info.nombre}{info.bono !== null ? ` ${signo(info.bono)}` : ""} · {s.modo === "10" ? "toma 10" : "tira el dado"}</span>}
          </p>
          {s.detalle && <p className="tl-detalle">{s.detalle}</p>}
          {s.estado === "devuelta" && s.nota_master && (
            <div className="tl-nota-master devuelta">
              <span className="etiqueta">El máster te la devuelve</span>
              <TextoDiscord texto={s.nota_master} />
            </div>
          )}
          {s.estado === "resuelta" && <Resultado s={s} />}
          {editable && (
            <div className="fila acciones-pie">
              {libres.length > 0 ? (
                <button type="button" className="boton chico secundario" disabled={copiar.isPending} onClick={() => copiar.mutate()}>
                  {copiar.isPending ? "Copiando…" : `Lo mismo ${libres.length === 1 ? `la semana ${libres[0]}` : `las semanas ${libres.join(", ")}`}`}
                </button>
              ) : <span />}
              <div className="fila">
                <button type="button" className="boton chico secundario" disabled={quitar.isPending} onClick={() => quitar.mutate()}>Quitar</button>
                <button type="button" className="boton chico" onClick={() => setEditando(true)}>Cambiar</button>
              </div>
            </div>
          )}
          {(quitar.error || copiar.error) && <p className="error">{(quitar.error ?? copiar.error)!.message}</p>}
        </>
      )}
    </section>
  );
}

export function Resultado({ s }: { s: Semana }) {
  const linea = lineaTirada(s);
  const o = Number(s.oro ?? 0);
  return (
    <div className="tl-resultado">
      {linea && <p className="tl-tirada">🎲 {linea}</p>}
      {s.resultado && <p>{s.resultado}</p>}
      {o !== 0 && <p className={`tl-oro ${o > 0 ? "gana" : "gasta"}`}>{oroConSigno(o)}</p>}
      {s.nota_master && (
        <div className="tl-nota-master">
          <span className="etiqueta">El máster</span>
          <TextoDiscord texto={s.nota_master} />
        </div>
      )}
    </div>
  );
}

function FormSemana({ n, s, ctx, cerrar }: { n: number; s?: Semana; ctx: Ctx; cerrar: () => void }) {
  const { jugadorId, periodo, proyectos, habs, abrirNuevo } = ctx;
  const qc = useQueryClient();
  const oficios = habs.filter((h) => ["profesion", "artesania", "interpretar"].includes(h.base));
  const enMarcha = (t: Proyecto["tipo"]) => proyectos.filter((p) => p.estado === "en_curso" && p.tipo === t);
  const [act, setAct] = useState<Actividad>(s?.actividad ?? (enMarcha("mundano").length ? "fabricar" : "trabajar"));
  const [proyecto, setProyecto] = useState<number | null>(s?.proyecto_id ?? enMarcha("mundano")[0]?.id ?? null);
  const [que, setQue] = useState(s?.que ?? (s ? "" : oficios.find((h) => h.vale && h.base === "profesion")?.que ?? oficios.find((h) => h.vale)?.que ?? ""));
  const [modo, setModo] = useState<"d20" | "10">(s?.modo ?? "10");
  const [detalle, setDetalle] = useState(s?.detalle ?? "");

  const tipo: Proyecto["tipo"] | null = act === "fabricar" ? "mundano" : act === "magico" ? "magico" : null;
  const disponibles = tipo ? enMarcha(tipo) : [];
  const p = tipo ? disponibles.find((x) => x.id === proyecto) : undefined;
  const pideDetalle = act === "investigar" || act === "otra";
  const lista = act === "trabajar" ? oficios : habs;
  const conTirada = tipo ? !!p : act !== "descansar" && !!que;
  const base = que ? habs.find((h) => h.que === que)?.base : undefined;
  const listo = (!tipo || !!p) && (act !== "trabajar" || !!que) && (!pideDetalle || detalle.trim() !== "");

  const elegir = (a: Actividad) => {
    setAct(a);
    const t = a === "fabricar" ? "mundano" : a === "magico" ? "magico" : null;
    if (t) setProyecto(enMarcha(t)[0]?.id ?? null);
    if (a === "trabajar" && !oficios.some((h) => h.que === que)) {
      setQue(oficios.find((h) => h.vale && h.base === "profesion")?.que ?? oficios.find((h) => h.vale)?.que ?? "");
    }
    if ((a === "investigar" || a === "otra") && !pideDetalle) setQue("");
  };
  const guardar = useMutation({
    mutationFn: () => ponerSemana(jugadorId, periodo.id, n, {
      actividad: act, detalle: detalle.trim(), proyecto: tipo ? proyecto : null,
      que: act === "trabajar" || pideDetalle ? que || null : null, modo,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tiempo-libre", jugadorId] }); cerrar(); },
  });

  return (
    <form className="tl-form" onSubmit={(e) => { e.preventDefault(); if (listo) guardar.mutate(); }}>
      <div className="tl-actividades" role="radiogroup" aria-label="Qué hace">
        {ACTIVIDADES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={act === x.id} className={`boton opcion ${act === x.id ? "elegida" : ""}`} onClick={() => elegir(x.id)}>
            <span aria-hidden="true">{x.icono}</span> {x.nombre}
          </button>
        ))}
      </div>
      <p className="nota">{actividad(act).ayuda}</p>

      {tipo && (disponibles.length ? (
        <label>
          <span className="etiqueta">Proyecto</span>
          <select className="campo" value={proyecto ?? ""} onChange={(e) => setProyecto(Number(e.target.value) || null)}>
            {disponibles.map((x) => (
              <option key={x.id} value={x.id}>{x.nombre}{x.cantidad > 1 ? ` ×${x.cantidad}` : ""} · {cifra(x.avance)} de {cifra(objetivo(x))} {unidad(x)}</option>
            ))}
          </select>
        </label>
      ) : (
        <div className="fila acciones-pie">
          <p className="nota">No tienes ningún {tipo === "mundano" ? "proyecto de Artesanía" : "objeto mágico"} en marcha.</p>
          <button type="button" className="boton chico secundario" onClick={() => abrirNuevo(tipo)}>Crear uno</button>
        </div>
      ))}
      {p && <p className="nota">{estimar(p, p.que_info?.bono ?? null)}</p>}

      {(act === "trabajar" || pideDetalle) && (
        <label>
          <span className="etiqueta">{act === "trabajar" ? "De qué trabaja" : "Tirada, si hace falta"}</span>
          <select className="campo" value={que} onChange={(e) => setQue(e.target.value)}>
            {(pideDetalle || !que) && <option value="">{pideDetalle ? "Sin tirada" : "Elige…"}</option>}
            {lista.map((h) => (
              <option key={h.que} value={h.que} disabled={!h.vale}>{h.nombre} {textoBono(h)}</option>
            ))}
          </select>
        </label>
      )}
      {act === "trabajar" && que && (
        <p className="nota">
          {base === "interpretar"
            ? "Cobra cada día de la semana según lo que saque: del montón (10), agradable (15), muy buena (20), memorable (25) o extraordinaria (30)."
            : "Gana la mitad del resultado en piezas de oro."}
        </p>
      )}

      {conTirada && (
        <div className="fila tl-modo">
          <label className="casilla-linea"><input type="radio" name={`modo-${n}`} checked={modo === "10"} onChange={() => setModo("10")} /> Tomar 10</label>
          <label className="casilla-linea"><input type="radio" name={`modo-${n}`} checked={modo === "d20"} onChange={() => setModo("d20")} /> Tirar el dado</label>
        </div>
      )}

      <label>
        <span className="etiqueta">{pideDetalle ? "Qué hace" : "Para el máster (opcional)"}</span>
        <textarea className="campo" rows={pideDetalle ? 3 : 2} maxLength={1000} value={detalle} onChange={(e) => setDetalle(e.target.value)}
          placeholder={act === "investigar" ? "Busco en los archivos del templo quién construyó la cripta." : act === "otra" ? "Entreno con el maestro de armas de la guardia." : ""} />
      </label>

      {guardar.error && <p className="error">{guardar.error.message}</p>}
      <div className="fila acciones-pie">
        <span />
        <div className="fila">
          <button type="button" className="boton chico secundario" onClick={cerrar}>Cancelar</button>
          <button className="boton chico" disabled={!listo || guardar.isPending}>{guardar.isPending ? "Guardando…" : "Guardar"}</button>
        </div>
      </div>
    </form>
  );
}

/* ----------------------------------------------------------- proyectos -- */

function Proyectos({ jugadorId, proyectos, habs, nuevo, setNuevo }: {
  jugadorId: string; proyectos: Proyecto[]; habs: Hab[]; nuevo: Proyecto["tipo"] | null; setNuevo: (t: Proyecto["tipo"] | null) => void;
}) {
  return (
    <section className="pagina tl-proyectos" id="proyectos">
      <h2>⚒ Proyectos</h2>
      {proyectos.length === 0 && !nuevo && (
        <p className="nota">Fabricar lleva semanas. Cada proyecto guarda lo que llevas hecho, de un tiempo libre a otro.</p>
      )}
      <div className="lista">
        {proyectos.map((p) => <TarjetaProyecto key={p.id} p={p} jugadorId={jugadorId} habs={habs} />)}
      </div>
      {nuevo ? (
        <FormProyecto key={nuevo} tipo={nuevo} jugadorId={jugadorId} habs={habs} cerrar={() => setNuevo(null)} />
      ) : (
        <div className="fila tl-nuevos">
          <button type="button" className="boton chico secundario" onClick={() => setNuevo("mundano")}>⚒ Nuevo con Artesanía</button>
          <button type="button" className="boton chico secundario" onClick={() => setNuevo("magico")}>✨ Nuevo objeto mágico</button>
        </div>
      )}
    </section>
  );
}

function TarjetaProyecto({ p, jugadorId, habs }: { p: Proyecto; jugadorId: string; habs: Hab[] }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const abandonar = useMutation({
    mutationFn: () => abandonarProyecto(jugadorId, p.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tiempo-libre", jugadorId] }),
  });
  if (editando) return <FormProyecto tipo={p.tipo} p={p} jugadorId={jugadorId} habs={habs} cerrar={() => setEditando(false)} />;
  return (
    <div className={`tl-proyecto ${p.estado}`}>
      <div className="fila">
        <b>{p.tipo === "mundano" ? "⚒" : "✨"} {p.nombre}{p.cantidad > 1 ? ` ×${p.cantidad}` : ""}</b>
        <span className={`sello ${p.estado === "terminado" ? "resuelta" : p.estado === "en_curso" ? "pendiente" : "rechazada"}`}>{ESTADO_PROYECTO[p.estado]}</span>
      </div>
      <FichaProyecto p={p} />
      {p.estado === "en_curso" && (
        <>
          <p className="nota">{estimar(p, p.que_info?.bono ?? null)}</p>
          <div className="fila acciones-pie">
            <span />
            <div className="fila">
              <button type="button" className="boton chico secundario" disabled={abandonar.isPending}
                onClick={() => { if (confirm(`¿Abandonar «${p.nombre}»? Lo pagado en materiales no se recupera.`)) abandonar.mutate(); }}>
                Abandonar
              </button>
              <button type="button" className="boton chico secundario" onClick={() => setEditando(true)}>Cambiar</button>
            </div>
          </div>
          {abandonar.error && <p className="error">{abandonar.error.message}</p>}
        </>
      )}
    </div>
  );
}

/** Los números del proyecto y su barra (lo comparten jugador y máster). */
export function FichaProyecto({ p }: { p: Proyecto }) {
  const total = objetivo(p);
  const cd = cdEfectiva(p);
  return (
    <>
      <p className="jugador-meta">
        {p.que_info?.nombre ?? p.que}{p.que_info?.bono != null ? ` ${signo(p.que_info.bono)}` : ""}
        {` · CD ${cd}`}{p.deprisa ? ` (deprisa: +${p.tipo === "mundano" ? 10 : 5})` : ""}
        {` · ${p.tipo === "mundano" ? "precio" : "precio base"} ${cifra(p.precio)} po`}
      </p>
      <span className="barra tl-barra" aria-hidden="true"><span style={{ width: `${Math.min(100, (p.avance / total) * 100)}%` }} /></span>
      <p className="jugador-meta">
        {cifra(p.avance)} de {cifra(total)} {unidad(p)}
        {p.materiales > 0 ? ` · materiales: ${oro(p.materiales)} por pagar` : p.pagado > 0 ? ` · materiales pagados: ${oro(p.pagado)}` : ""}
      </p>
    </>
  );
}

function FormProyecto({ tipo, p, jugadorId, habs, cerrar }: { tipo: Proyecto["tipo"]; p?: Proyecto; jugadorId: string; habs: Hab[]; cerrar: () => void }) {
  const qc = useQueryClient();
  const empezado = !!p && (p.avance > 0 || p.pagado > 0);
  const opciones = tipo === "mundano" ? habs.filter((h) => h.base === "artesania") : habs;
  const porDefecto = tipo === "mundano"
    ? opciones.find((h) => h.vale)?.que ?? opciones[0]?.que ?? ""
    : opciones.find((h) => h.que === "hab:conocimiento-conjuros")?.que ?? "";
  const [nombre, setNombre] = useState(p?.nombre ?? "");
  const [cantidad, setCantidad] = useState(String(p?.cantidad ?? 1));
  const [que, setQue] = useState(p?.que ?? porDefecto);
  const [precio, setPrecio] = useState(p ? String(p.precio).replace(".", ",") : "");
  const [cd, setCd] = useState(p ? String(p.cd) : "");
  const [deprisa, setDeprisa] = useState(p?.deprisa ?? false);
  const [ingles, setIngles] = useState(p?.ingles ?? "");

  const nPrecio = numero(precio);
  const nCd = Number(cd);
  const valido = nombre.trim() !== "" && nPrecio > 0 && Number.isFinite(nPrecio) && Number.isInteger(nCd) && nCd >= 1 && nCd <= 80 && que !== "";
  const datos: DatosProyecto = { nombre: nombre.trim(), tipo, que, precio: nPrecio, cd: nCd, cantidad: Math.max(1, Number(cantidad) || 1), deprisa, ingles: ingles.trim() };
  const bono = habs.find((h) => h.que === que)?.bono ?? null;

  const guardar = useMutation({
    mutationFn: () => (p ? cambiarProyecto(jugadorId, p.id, datos) : crearProyecto(jugadorId, datos).then(() => undefined)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tiempo-libre", jugadorId] }); cerrar(); },
  });

  return (
    <form className="tl-form tl-proyecto-form" onSubmit={(e) => { e.preventDefault(); if (valido) guardar.mutate(); }}>
      <span className="etiqueta">{p ? "Cambiar el proyecto" : tipo === "mundano" ? "Nuevo proyecto de Artesanía" : "Nuevo objeto mágico"}</span>
      <div className="rejilla-campos ancha">
        <label><span className="etiqueta">Qué fabrica</span>
          <input className="campo" maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={tipo === "mundano" ? "Espada larga" : "Capa de resistencia +1"} />
        </label>
        <label><span className="etiqueta">Con qué habilidad</span>
          <select className="campo" value={que} disabled={empezado} onChange={(e) => setQue(e.target.value)}>
            {!que && <option value="">Elige…</option>}
            {opciones.map((h) => <option key={h.que} value={h.que} disabled={!h.vale}>{h.nombre} {textoBono(h)}</option>)}
          </select>
        </label>
      </div>
      <div className="rejilla-campos">
        <label><span className="etiqueta">{tipo === "mundano" ? "Precio (po)" : "Precio base (po)"}</span>
          <input className="campo cifra" inputMode="decimal" value={precio} disabled={empezado} onChange={(e) => setPrecio(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="15" />
        </label>
        <label><span className="etiqueta">CD</span>
          <input className="campo cifra" inputMode="numeric" value={cd} disabled={empezado} onChange={(e) => setCd(e.target.value.replace(/\D/g, ""))} placeholder={tipo === "mundano" ? "15" : "8"} />
        </label>
        <label><span className="etiqueta">Cuántos</span>
          <input className="campo cifra" inputMode="numeric" value={cantidad} disabled={empezado} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, ""))} />
        </label>
      </div>
      <label className="casilla-linea">
        <input type="checkbox" checked={deprisa} onChange={(e) => setDeprisa(e.target.checked)} />
        {tipo === "mundano" ? "Ir deprisa: +10 a la CD (y avanzas más)" : "Ir deprisa: el doble de rápido, +5 a la CD"}
      </label>
      <label><span className="etiqueta">Nombre en inglés (opcional, para buscarlo en d20pfsrd)</span>
        <input className="campo" maxLength={120} value={ingles} onChange={(e) => setIngles(e.target.value)} placeholder={tipo === "mundano" ? "Longsword" : "Cloak of Resistance +1"} />
      </label>

      {empezado && <p className="nota">Ya está empezado: el precio, la CD y la habilidad te los cambia el máster.</p>}
      <p className="nota">
        {tipo === "mundano"
          ? "CD: arma sencilla 12, marcial 15, exótica 18; arco 12 (compuesto 15); armadura o escudo, 10 + su bonificador a la CA. La gran calidad va aparte, como otro proyecto: CD 20 y 300 po (armas) o 150 po (armaduras)."
          : "CD: 5 + el nivel de lanzador del objeto, y +5 por cada requisito que te falte. El precio es el base, sin la gran calidad del arma o la armadura."}
        {" "}
        <EnlaceRegla jugadorId={jugadorId} titulo={tipo === "mundano" ? "Fabricar objetos con Artesanía" : "Crear objetos mágicos"}>📜 Ver las reglas</EnlaceRegla>
      </p>
      {valido && !empezado && (
        <p className="nota tl-cuenta">
          Materiales: {oro(materialesDe(tipo, nPrecio))} ({tipo === "mundano" ? "un tercio del precio" : "la mitad del precio base"}), que se pagan la primera semana.{" "}
          {estimar({ tipo, precio: nPrecio, cd: nCd, deprisa, avance: 0 }, bono)}
        </p>
      )}

      {guardar.error && <p className="error">{guardar.error.message}</p>}
      <div className="fila acciones-pie">
        <span />
        <div className="fila">
          <button type="button" className="boton chico secundario" onClick={cerrar}>Cancelar</button>
          <button className="boton chico" disabled={!valido || guardar.isPending}>{guardar.isPending ? "Guardando…" : p ? "Guardar" : "Crear"}</button>
        </div>
      </div>
    </form>
  );
}
