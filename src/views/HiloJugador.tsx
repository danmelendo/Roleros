import { Fragment, useEffect, useRef, useState } from "react";
import { useVerUltima } from "../lib/verUltima";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { adjuntarImagen, estadoHilo, hilo, listaY, nombrePj, responderHilo, retirarPublicacion, type ImagenNueva, type Publicacion } from "../lib/api";
import { TIPOS_PUB, defTipo, type TipoPub } from "../lib/cronica";
import { useCampanaDe, usePersonajes, usePnjs } from "../lib/usarCampana";
import { yaTirada } from "../lib/tiradas";
import { nubeConfigurada } from "../lib/supabase";
import { TarjetaPublicacion } from "../components/Publicacion";
import { CampoTexto, TextoDiscord } from "../components/TextoDiscord";
import { AVISO_IMAGENES, ElegirImagenes, SOLO_IMAGEN } from "../components/Imagenes";
import { BotonTirar, useCanales } from "./Cronica";
import { marcarCronicaVista } from "./Jugador";
import { marcarHiloVisto, vistoHasta } from "../lib/vistos";
import { EscenaVista } from "../components/EscenaHilo";
import { EsperaJugador } from "../components/Espera";
import { SaltarAlFinal } from "../components/FilaHilo";
import { useVotacionesJugador, VotacionesCtx } from "../components/Votacion";
import { usePedirFondo } from "../lib/fondo";

/* Un hilo, entero y en orden: la publicación que lo abre y todo lo que ha
   pasado después (tiradas pedidas, respuestas del máster y de los jugadores).
   Quien participa puede responder aquí y tirar lo que le toca. */

// En un hilo se responde. Con quién va lo fija quien lo abre, pero cualquiera
// que responda puede sumar a más gente (varios a la vez).
const TIPOS_RESPUESTA = TIPOS_PUB.filter((t) => !t.soloMaster);
const alternar = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

function Responder({ jugadorId, raiz, alResponder }: { jugadorId: string; raiz: Publicacion; alResponder: () => void }) {
  const [tipo, setTipo] = useState<TipoPub>("charla");
  const [texto, setTexto] = useState("");
  const [con, setCon] = useState<string[]>([]);
  const [conPnj, setConPnj] = useState<number[]>([]);
  const [sumando, setSumando] = useState(false);
  const [imagenes, setImagenes] = useState<ImagenNueva[]>([]);
  const def = defTipo(tipo)!;
  const campana = useCampanaDe(jugadorId).id;
  const jugadores = usePersonajes(campana);
  const pnjs = usePnjs(campana);
  // Quien ya está no se ofrece.
  const dentro = new Set((raiz.participantes ?? []).map((x) => x.id));
  const pnjsDentro = new Set((raiz.con_quien ?? []).filter((x) => x.pnj).map((x) => x.nombre));
  const fuera = (jugadores.data ?? []).filter((j) => j.activo && !j.pnj && j.id !== jugadorId && !dentro.has(j.id));
  const pnjsFuera = (pnjs.data ?? []).filter((n) => n.canal_id === raiz.canal_id && !pnjsDentro.has(n.nombre));
  const elegidos = [
    ...fuera.filter((j) => con.includes(j.id)).map(nombrePj),
    ...pnjsFuera.filter((n) => conPnj.includes(n.id)).map((n) => n.nombre),
  ];
  const enviar = useMutation({
    mutationFn: async () => {
      const id = await responderHilo(jugadorId, raiz.id, tipo, texto.trim() || SOLO_IMAGEN, con, conPnj);
      // Lo escrito ya está publicado: aunque falle una imagen, no se repite.
      setTexto("");
      for (const im of imagenes) await adjuntarImagen(jugadorId, id, im);
    },
    onSuccess: () => {
      setCon([]);
      setConPnj([]);
      setSumando(false);
      setImagenes([]);
    },
    onSettled: alResponder,
  });
  const falta = !texto.trim() && !imagenes.length;
  return (
    <form className="pagina escribir" onSubmit={(e) => { e.preventDefault(); if (!falta) enviar.mutate(); }}>
      <label>
        <span className="etiqueta">Responder en el hilo</span>
        <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPub)}>
          {TIPOS_RESPUESTA.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
      </label>
      {(fuera.length > 0 || pnjsFuera.length > 0) && (
        <div className="con-quien-elegir">
          {!sumando ? (
            <button type="button" className="boton chico secundario" onClick={() => setSumando(true)}>➕ Sumar a la conversación</button>
          ) : (
            <>
              <span className="etiqueta">Sumar a <span className="tenue-inline">(toca uno o varios)</span></span>
              <div className="chips">
                {fuera.map((j) => (
                  <button key={j.id} type="button" aria-pressed={con.includes(j.id)} className={`chip ${con.includes(j.id) ? "activo" : ""}`} onClick={() => setCon((xs) => alternar(xs, j.id))}>
                    {nombrePj(j)}
                  </button>
                ))}
                {pnjsFuera.map((n) => (
                  <button key={`pnj-${n.id}`} type="button" aria-pressed={conPnj.includes(n.id)} className={`chip pnj ${conPnj.includes(n.id) ? "activo" : ""}`} title={n.descripcion ?? undefined} onClick={() => setConPnj((xs) => alternar(xs, n.id))}>
                    🎭 {n.nombre}
                  </button>
                ))}
              </div>
              {raiz.privado && con.length > 0 && <p className="nota">El hilo es privado: quien sumes podrá leerlo entero.</p>}
            </>
          )}
        </div>
      )}
      <CampoTexto placeholder={elegidos.length ? `Para ${listaY(elegidos)}. ${def.pista}` : def.pista} valor={texto} cambiar={setTexto} />
      <ElegirImagenes valor={imagenes} cambiar={setImagenes} aviso={AVISO_IMAGENES} />
      {def.master === "siempre" && <span className="nota">El máster decide qué pasa: si hace falta tirar, te lo pedirá.</span>}
      <button className="boton" disabled={falta || enviar.isPending}>
        {enviar.isPending ? "Enviando…" : elegidos.length ? `Responder y sumar a ${listaY(elegidos)}` : "Responder"}
      </button>
      {enviar.error && <p className="error">{enviar.error.message}</p>}
    </form>
  );
}

/** Lo último del hilo: la última respuesta (o, si no hay, la que lo abre). */
export const ultimaRespuesta = () =>
  (document.querySelector(".hilo-respuestas > :last-child") as HTMLElement | null) ?? (document.querySelector(".hilo-pantalla > .pub, main > .pub") as HTMLElement | null);

export function HiloJugador() {
  const { jugadorId, hiloId } = useParams({ from: "/j/$jugadorId/cronica/$hiloId" });
  const qc = useQueryClient();
  const raiz = Number(hiloId);
  // Hasta dónde lo había leído este móvil ANTES de abrirlo (la consulta lo marca enseguida).
  const antes = useRef<{ raiz: number; visto: string | null } | null>(null);
  if (antes.current?.raiz !== raiz) antes.current = { raiz, visto: vistoHasta(jugadorId, raiz) };
  const verVotacion = useVotacionesJugador(jugadorId, raiz);
  const estado = useQuery({ queryKey: ["estado-hilo", jugadorId, raiz], queryFn: () => estadoHilo(jugadorId, raiz), enabled: nubeConfigurada, refetchInterval: 60_000 });
  const datos = useQuery({
    queryKey: ["hilo", jugadorId, raiz],
    queryFn: async () => {
      const h = await hilo(jugadorId, raiz);
      marcarCronicaVista(jugadorId);
      // Leído hasta lo último que hay (hora del servidor).
      const ultima = [h.raiz, ...h.respuestas].map((p) => p.created_at).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
      if (ultima) marcarHiloVisto(jugadorId, raiz, ultima);
      return h;
    },
    enabled: nubeConfigurada,
    refetchInterval: 8_000, // con el hilo abierto, lo que pida el máster aparece enseguida
    staleTime: 0,
  });
  const { activos } = useCanales(useCampanaDe(jugadorId).id);
  const canal = activos.find((c) => c.id === datos.data?.raiz.canal_id);
  usePedirFondo(canal);

  // Devuelve la promesa: el botón sigue «Tirando…» hasta que el resultado ya está en el hilo.
  const refrescar = () =>
    Promise.all(["hilo", "cronica", "mis-hilos", "mis-tiradas", "avisos"].map((k) => qc.invalidateQueries({ queryKey: [k, jugadorId] })));

  // Lo que te toca tirar en este hilo va abajo, junto a responder, siempre a la vista.
  // Al entrar (o cuando llega una petición nueva) se baja hasta ahí.
  const porTirar = (datos.data?.respuestas ?? []).filter((p) => p.tipo === "peticion" && p.para === jugadorId && !yaTirada(p));
  // Lo que no ha visto: lo de otros posterior a su última visita (o a lo último que escribió él).
  const nuevas = (() => {
    const d = datos.data;
    if (!d) return { primera: null as number | null, n: 0, todo: false };
    const mio = (p: Publicacion) => p.jugador_id === jugadorId && p.origen !== "master";
    const propias = [d.raiz, ...d.respuestas].filter(mio).map((p) => Date.parse(p.created_at));
    const desde = Math.max(Date.parse(antes.current?.visto ?? "") || 0, ...propias, 0);
    if (!desde) return { primera: null, n: 0, todo: true }; // nunca lo había abierto: desde el principio
    const otras = d.respuestas.filter((p) => !mio(p) && Date.parse(p.created_at) > desde);
    return { primera: otras[0]?.id ?? null, n: otras.length, todo: false };
  })();
  // Te has perdido mucho y hay resumen: arriba, con el resumen abierto.
  const conResumen = !!estado.data?.resumen && nuevas.n >= 8;
  const irANuevo = () => document.getElementById("hilo-nuevo")?.scrollIntoView({ behavior: "smooth", block: "start" });
  // Al entrar: lo primero que no has visto; si no hay nada nuevo, la última respuesta (si hay que tirar, manda «Te toca tirar»).
  const respuestasRef = useVerUltima(datos.data?.raiz.id ?? "", !!datos.data && estado.isFetched && porTirar.length === 0,
    () => (nuevas.todo || conResumen ? "arriba" : nuevas.primera !== null ? document.getElementById("hilo-nuevo") : null));
  const caja = useRef<HTMLDivElement>(null);
  const fin = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // Lo tuyo sin respuestas aún se puede retirar.
  const retirar = useMutation({
    mutationFn: () => retirarPublicacion(jugadorId, raiz),
    onSuccess: async () => { await refrescar(); navigate({ to: "/j/$jugadorId/cronica", params: { jugadorId } }); },
  });
  const vistas = useRef(new Set<number>());
  useEffect(() => {
    const nuevas = porTirar.filter((p) => !vistas.current.has(p.id));
    if (!nuevas.length) return;
    nuevas.forEach((p) => vistas.current.add(p.id));
    caja.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [porTirar.map((p) => p.id).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const volver = (
    <Link to="/j/$jugadorId/cronica" params={{ jugadorId }} className="boton chico claro volver-canal">
      ← {canal ? `#${canal.nombre}` : "Crónica"}
    </Link>
  );
  if (datos.isLoading) return <>{volver}<p className="tenue-claro">Cargando…</p></>;
  if (datos.error || !datos.data) return <>{volver}<p className="error-claro">{datos.error?.message ?? "Ese hilo no existe"}</p></>;

  const { raiz: r, respuestas } = datos.data;
  const abierto = r.estado === "libre" || r.estado === "pendiente" || r.estado === "espera";
  const gente = r.participantes ?? [];
  return (
    <VotacionesCtx.Provider value={verVotacion}>
    <div className="hilo-pantalla">
      {volver}
      {gente.length > 0 && (
        <p className="tenue-claro">
          {gente.length > 1 ? "👥 Hilo de grupo" : "👤 Hilo individual"}: {gente.map((x) => (x.id === jugadorId ? "tú" : x.nombre)).join(", ")}
          {r.privado && " · privado"}
        </p>
      )}
      {estado.data && <EscenaVista e={estado.data} perdidos={conResumen ? nuevas.n : 0} seguir={conResumen ? irANuevo : undefined} />}
      <TarjetaPublicacion p={r} enHilo pie={r.jugador_id === jugadorId && (r.estado === "libre" || r.estado === "pendiente") && respuestas.length === 0 ? (
        <div className="pub-pie fila">
          <button className="boton chico secundario pub-retirar" disabled={retirar.isPending}
            onClick={() => confirm("¿Retirar esta publicación?") && retirar.mutate()}>Retirar</button>
          {retirar.error && <span className="error">{retirar.error.message}</span>}
        </div>
      ) : undefined} />
      {respuestas.length > 0 && (
        <div ref={respuestasRef} className="hilo-respuestas">
          {respuestas.map((p) => (
            <Fragment key={p.id}>
              {p.id === nuevas.primera && (
                <div id="hilo-nuevo" className="hilo-nuevo"><span>Nuevo desde tu última visita · {nuevas.n}</span></div>
              )}
              <TarjetaPublicacion p={p} enHilo />
            </Fragment>
          ))}
        </div>
      )}
      {porTirar.length > 0 && (
        <div ref={caja} className="pagina te-toca-tirar">
          <h2>🎲 Te toca tirar</h2>
          {porTirar.map((p) => (
            <div key={p.id} className="te-toca-una">
              {p.texto && p.texto !== "Tira." && <TextoDiscord className="pub-texto" texto={p.texto} />}
              <BotonTirar jugadorId={jugadorId} p={p} alTirar={refrescar} />
            </div>
          ))}
          <p className="nota">La tirada la hace la app con tu ficha. El resultado sale aquí mismo, en el hilo.</p>
        </div>
      )}
      <div ref={fin} className="hilo-fin">
        {abierto && <EsperaJugador espera={r.espera} jugadorId={jugadorId} />}
        {abierto ? (
          <Responder jugadorId={jugadorId} raiz={r} alResponder={refrescar} />
        ) : (
          <p className="tenue-claro">Este hilo está cerrado. Para seguir, abre uno nuevo en el canal.</p>
        )}
      </div>
      <SaltarAlFinal fin={fin} ultima={ultimaRespuesta} />
    </div>
    </VotacionesCtx.Provider>
  );
}
