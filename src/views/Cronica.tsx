import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { cronica, listaY, listarCanales, misHilos, misTiradas, nombrePj, publicar, adjuntarImagen, type Canal, type ImagenNueva, type Publicacion } from "../lib/api";
import { useCampanaDe, usePersonajes, usePnjs } from "../lib/usarCampana";
import { yaTirada } from "../lib/tiradas";
import { defTipo, TIPOS_PUB, type TipoPub } from "../lib/cronica";
import { nubeConfigurada } from "../lib/supabase";
import { TarjetaPublicacion } from "../components/Publicacion";
import { FilaHilo, masReciente } from "../components/FilaHilo";
import { Avisos } from "../components/Avisos";
import { abrirTirada } from "../components/TiradaAnimada";
import { CampoTexto } from "../components/TextoDiscord";
import { AVISO_IMAGENES, ElegirImagenes, SOLO_IMAGEN } from "../components/Imagenes";
import { marcarCronicaVista } from "./Jugador";
import { usePedirFondo } from "../lib/fondo";

/* La crónica: en cada canal, los hilos abiertos en filas, por actividad (lo
   que se movió último, arriba). Cada hilo se abre aparte (HiloJugador), con
   todo en orden. Retirar lo propio sin respuestas se hace dentro del hilo. */

const CLAVE_CANAL = "roleros:canal";
const canalGuardado = () => {
  try { return Number(localStorage.getItem(CLAVE_CANAL)) || null; } catch { return null; }
};

/** Canales de una campaña y el elegido (recordado en este móvil). */
export function useCanales(campana: string | undefined) {
  const canales = useQuery({ queryKey: ["canales", campana], queryFn: () => listarCanales(campana!), enabled: nubeConfigurada && !!campana });
  const [elegido, setElegido] = useState<number | null>(canalGuardado);
  const activos = (canales.data ?? []).filter((c) => c.activo);
  const canal = activos.find((c) => c.id === elegido) ?? activos[0];
  const elegir = (id: number) => {
    try { localStorage.setItem(CLAVE_CANAL, String(id)); } catch { /* sin almacenamiento */ }
    setElegido(id);
  };
  return { canales, activos, canal, elegir };
}

/** Cabecera del canal: el nombre y la descripción. Mientras se ve, el fondo es el del canal (si tiene). */
export function CabeceraCanal({ canal }: { canal: Canal }) {
  usePedirFondo(canal);
  return (
    <div className="cabecera-canal">
      <span className="cabecera-canal-nombre"># {canal.nombre}</span>
      {canal.descripcion && <span className="cabecera-canal-texto">{canal.descripcion}</span>}
    </div>
  );
}

export function ChipsCanales({ activos, canal, elegir, contar }: { activos: Canal[]; canal?: Canal; elegir: (id: number) => void; contar?: (id: number) => number }) {
  if (activos.length < 2) return null;
  return (
    <nav className="chips canales" aria-label="Canales">
      {activos.map((c) => {
        const n = contar?.(c.id) ?? 0;
        return (
          <button key={c.id} type="button" aria-pressed={c.id === canal?.id} className={`chip ${c.id === canal?.id ? "activo" : ""}`} onClick={() => elegir(c.id)}>
            # {c.nombre}
            {n > 0 && <span className="globo">{n}</span>}
          </button>
        );
      })}
    </nav>
  );
}

export function Escribir({ jugadorId, canal }: { jugadorId: string; canal: Canal }) {
  const qc = useQueryClient();
  const jugadores = usePersonajes(canal.campana_id);
  const pnjs = usePnjs(canal.campana_id);
  const otros = (jugadores.data ?? []).filter((j) => j.activo && !j.pnj && j.id !== jugadorId);
  const aqui = (pnjs.data ?? []).filter((n) => n.canal_id === canal.id);
  const [tipo, setTipo] = useState<TipoPub>("charla");
  const [texto, setTexto] = useState("");
  const [con, setCon] = useState<string[]>([]);
  const [conPnj, setConPnj] = useState<number[]>([]);
  const [privado, setPrivado] = useState(false);
  const [imagenes, setImagenes] = useState<ImagenNueva[]>([]);
  const def = defTipo(tipo)!;
  const conAlguien = tipo !== "pensamiento"; // lo que se piensa no va dirigido a nadie
  const elegidos = conAlguien
    ? [
        ...otros.filter((j) => con.includes(j.id)).map(nombrePj),
        ...aqui.filter((n) => conPnj.includes(n.id)).map((n) => n.nombre),
      ]
    : [];

  const enviar = useMutation({
    mutationFn: async () => {
      const id = await publicar(jugadorId, {
        canal: canal.id,
        tipo,
        texto: texto.trim() || SOLO_IMAGEN,
        con: conAlguien ? con : [],
        pnjs: conAlguien ? conPnj : [],
        privado,
      });
      // Lo escrito ya está publicado: aunque falle una imagen, no se repite.
      setTexto("");
      for (const im of imagenes) await adjuntarImagen(jugadorId, id, im);
    },
    onSuccess: () => {
      setCon([]);
      setConPnj([]);
      setImagenes([]);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["cronica", jugadorId, canal.id] }),
  });
  const falta = !texto.trim() && !imagenes.length;
  const alternar = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  return (
    <form
      className="pagina escribir"
      onSubmit={(e) => {
        e.preventDefault();
        if (!falta) enviar.mutate();
      }}
    >
      <label>
        <span className="etiqueta">Qué es</span>
        <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPub)}>
          {TIPOS_PUB.filter((t) => !t.soloMaster).map((t) => (
            <option key={t.id} value={t.id}>{t.nombre}</option>
          ))}
        </select>
      </label>
      {conAlguien && (otros.length > 0 || aqui.length > 0) && (
        <div className="con-quien-elegir">
          <span className="etiqueta">Con quién <span className="tenue-inline">(toca uno o varios, si va con alguien)</span></span>
          <div className="chips">
            {otros.map((j) => (
              <button
                key={j.id}
                type="button"
                aria-pressed={con.includes(j.id)}
                className={`chip ${con.includes(j.id) ? "activo" : ""}`}
                onClick={() => setCon((xs) => alternar(xs, j.id))}
              >
                {nombrePj(j)}
              </button>
            ))}
            {aqui.map((n) => (
              <button
                key={`pnj-${n.id}`}
                type="button"
                aria-pressed={conPnj.includes(n.id)}
                className={`chip pnj ${conPnj.includes(n.id) ? "activo" : ""}`}
                title={n.descripcion ?? undefined}
                onClick={() => setConPnj((xs) => alternar(xs, n.id))}
              >
                🎭 {n.nombre}
              </button>
            ))}
          </div>
          {aqui.some((n) => n.descripcion) && (
            <ul className="pnjs-aqui">
              {aqui.filter((n) => n.descripcion).map((n) => (
                <li key={n.id}><b>{n.nombre}</b>: {n.descripcion}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <CampoTexto placeholder={elegidos.length ? `Con ${listaY(elegidos)}. ${def.pista}` : def.pista} valor={texto} cambiar={setTexto} />
      <ElegirImagenes valor={imagenes} cambiar={setImagenes} aviso={AVISO_IMAGENES} />
      <div className="escribir-opciones">
        {def.master === "siempre" && <span className="nota">El máster decide qué pasa: si hace falta tirar, te lo pedirá.</span>}
        <label className="casilla-linea">
          <input type="checkbox" checked={privado} onChange={(e) => setPrivado(e.target.checked)} />
          {conAlguien && con.length ? " Conversación privada (solo vosotros y el máster)" : " Solo para el máster"}
        </label>
      </div>
      <button className="boton" disabled={falta || enviar.isPending}>{enviar.isPending ? "Enviando…" : `Publicar en #${canal.nombre}`}</button>
      {enviar.error && <p className="error">{enviar.error.message}</p>}
    </form>
  );
}

/** El botón de tirar lo que te ha pedido el máster. */
/** El botón de tirar: abre la tirada a pantalla completa (el d20 que se toca). Al cerrarla, se refresca. */
export function BotonTirar({ jugadorId, p, alTirar }: { jugadorId: string; p: Publicacion; alTirar: () => unknown }) {
  return (
    <div className="tirar-peticion">
      <button className="boton" onClick={() => abrirTirada(jugadorId, p, alTirar)}>
        🎲 {p.modo === "d20" ? `Tirar ${p.habilidad ?? ""}` : `Tomar ${p.modo} en ${p.habilidad ?? ""}`}
      </button>
    </div>
  );
}

/** Lo que el máster te pide tirar. Se tira DENTRO del hilo: aquí solo hay un
    aviso que lleva a él. La excepción es quien escucha a escondidas: no ve la
    conversación, así que tira aquí y aquí ve lo que le salió. */
function TePidenTirar({ jugadorId }: { jugadorId: string }) {
  const qc = useQueryClient();
  const tiradas = useQuery({ queryKey: ["mis-tiradas", jugadorId], queryFn: () => misTiradas(jugadorId), enabled: nubeConfigurada, refetchInterval: 30_000, staleTime: 0 });
  const lista = tiradas.data ?? [];
  const enHilos = lista.filter((t) => t.ve_hilo && !yaTirada(t) && t.responde_a !== null);
  const aCiegas = lista.filter((t) => !t.ve_hilo && (!yaTirada(t) || Date.now() - Date.parse(t.tirada_at ?? "") < 6 * 3600_000));
  if (!enHilos.length && !aCiegas.length) return null;
  const refrescar = () => Promise.all(["mis-tiradas", "cronica", "hilo", "mis-hilos", "avisos"].map((k) => qc.invalidateQueries({ queryKey: [k, jugadorId] })));
  // Una entrada por hilo, aunque pida varias tiradas.
  const hilos = [...new Map(enHilos.map((t) => [t.responde_a!, t])).values()];
  return (
    <>
      {hilos.map((t) => (
        <Link key={t.id} to="/j/$jugadorId/cronica/$hiloId" params={{ jugadorId, hiloId: String(t.responde_a) }} className="pagina te-piden-aviso">
          <span>🎲 El máster te pide tirar <b>{enHilos.filter((x) => x.responde_a === t.responde_a).map((x) => x.habilidad).join(", ")}</b></span>
          <span className="boton chico">Ir al hilo a tirar →</span>
        </Link>
      ))}
      {aCiegas.map((t) => (
        <TarjetaPublicacion
          key={t.id}
          p={t}
          enHilo
          pie={
            !yaTirada(t) ? (
              <>
                <BotonTirar jugadorId={jugadorId} p={t} alTirar={refrescar} />
                <p className="nota">No ves esa conversación: tira, y el máster decide de qué te enteras.</p>
              </>
            ) : (
              <p className="nota">No ves esa conversación: el máster decide de qué te enteras.</p>
            )
          }
        />
      ))}
    </>
  );
}

/** Los hilos abiertos en los que participas (de todos los canales), por actividad: lo que te toca, a mano. */
function MisHilos({ jugadorId, canales }: { jugadorId: string; canales: Canal[] }) {
  const mios = useMisHilos(jugadorId);
  const lista = mios.data ?? [];
  if (!lista.length) return null;
  const nombreCanal = (id: number) => canales.find((c) => c.id === id)?.nombre ?? "?";
  return (
    <section className="pagina">
      <h2>Tus hilos</h2>
      <div className="hilo-filas">
        {lista.slice().sort(masReciente).map((h) => <FilaHilo key={h.id} h={h} mio={h} yo={jugadorId} canal={nombreCanal(h.canal_id)} />)}
      </div>
    </section>
  );
}

const useMisHilos = (jugadorId: string) =>
  useQuery({ queryKey: ["mis-hilos", jugadorId], queryFn: () => misHilos(jugadorId), enabled: nubeConfigurada, refetchInterval: 30_000, staleTime: 0 });

/** Los hilos ya cerrados del canal: aparte y plegados, para que no se mezclen con los abiertos. */
function Archivados({ jugadorId, canal }: { jugadorId: string; canal: Canal }) {
  const [abierto, setAbierto] = useState(false);
  const hilos = useQuery({
    queryKey: ["cronica", jugadorId, canal.id, "archivados"],
    queryFn: () => cronica(jugadorId, canal.id, undefined, true),
    enabled: nubeConfigurada && abierto,
  });
  const lista = (hilos.data ?? []).slice().sort(masReciente); // lo último que se movió, arriba
  return (
    <details className="pagina plegable archivados" onToggle={(e) => setAbierto((e.target as HTMLDetailsElement).open)}>
      <summary>
        <h2>Hilos archivados</h2>
        <span className="tenue">resueltos o cerrados</span>
      </summary>
      {hilos.isLoading && <p className="tenue">Cargando…</p>}
      {hilos.data?.length === 0 && <p className="tenue">Aún no se ha cerrado ningún hilo en #{canal.nombre}.</p>}
      <div className="hilo-filas">
        {lista.map((p) => <FilaHilo key={p.id} h={p} yo={jugadorId} />)}
      </div>
    </details>
  );
}

/** El canal: solo los hilos abiertos, en filas, lo que se movió último arriba. */
function ListaHilos({ jugadorId, canal }: { jugadorId: string; canal: Canal }) {
  const recientes = useQuery({
    queryKey: ["cronica", jugadorId, canal.id],
    queryFn: () => cronica(jugadorId, canal.id),
    enabled: nubeConfigurada,
    refetchInterval: 30_000,
    staleTime: 0, // al entrar, lo último: el máster puede haber pedido una tirada hace un momento
  });
  const [antiguas, setAntiguas] = useState<Publicacion[]>([]);
  const [sinMas, setSinMas] = useState(false);
  useEffect(() => { setAntiguas([]); setSinMas(false); }, [canal.id]);
  const todas = [...antiguas, ...(recientes.data ?? []).filter((p) => !antiguas.some((a) => a.id === p.id))];

  const anteriores = useMutation({
    mutationFn: () => cronica(jugadorId, canal.id, todas[0]?.id),
    onSuccess: (mas) => {
      if (mas.length < 60) setSinMas(true);
      setAntiguas((a) => [...mas, ...a]);
    },
  });
  // Lo tuyo trae de mis_hilos si hay algo nuevo o te esperan.
  const mios = useMisHilos(jugadorId);
  const mio = (id: number) => mios.data?.find((h) => h.id === id);

  useEffect(() => {
    if (recientes.isSuccess) marcarCronicaVista(jugadorId);
  }, [recientes.isSuccess, recientes.dataUpdatedAt, jugadorId]);

  if (recientes.isLoading) return <p className="tenue-claro">Cargando…</p>;
  if (recientes.error) return <p className="error-claro">{recientes.error.message}</p>;

  return (
    <>
      {todas.length >= 60 && !sinMas && (
        <button className="boton chico claro centrado" disabled={anteriores.isPending} onClick={() => anteriores.mutate()}>
          {anteriores.isPending ? "Cargando…" : "Ver anteriores"}
        </button>
      )}
      {todas.length === 0 ? (
        <p className="tenue-claro">No hay hilos abiertos en #{canal.nombre}.</p>
      ) : (
        <section className="pagina">
          <div className="hilo-filas">
            {todas.slice().sort(masReciente).map((p) => <FilaHilo key={p.id} h={p} mio={mio(p.id)} yo={jugadorId} />)}
          </div>
        </section>
      )}
    </>
  );
}

export function Cronica() {
  const { jugadorId } = useParams({ from: "/j/$jugadorId" });
  const { canales, activos, canal, elegir } = useCanales(useCampanaDe(jugadorId).id);

  if (canales.isPending) return <p className="tenue-claro">Cargando…</p>;
  if (canales.error) return <p className="error-claro">{canales.error.message}</p>;
  if (!canal) return <p className="tenue-claro">El máster todavía no ha abierto ningún canal.</p>;

  return (
    <>
      <Avisos jugadorId={jugadorId} />
      <TePidenTirar jugadorId={jugadorId} />
      <MisHilos jugadorId={jugadorId} canales={activos} />
      <ChipsCanales activos={activos} canal={canal} elegir={elegir} />
      <CabeceraCanal canal={canal} />
      <ListaHilos key={`l-${canal.id}`} jugadorId={jugadorId} canal={canal} />
      <Escribir key={`e-${canal.id}`} jugadorId={jugadorId} canal={canal} />
      <Archivados key={`a-${canal.id}`} jugadorId={jugadorId} canal={canal} />
    </>
  );
}
