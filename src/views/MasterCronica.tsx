import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate } from "@tanstack/react-router";
import { adjuntarImagenMaster, crearVotacion, cronicaMaster, imagenesPorAprobar, nombrePj, publicacionesPendientes, publicarComoMaster, type ImagenNueva, type Jugador, type Publicacion } from "../lib/api";
import { TIPOS_PUB } from "../lib/cronica";
import { useSesion } from "../lib/sesion";
import { SIN_FICHA } from "../lib/tiradas";
import { ElegirTirada, extraNum, sinTirada, type Eleccion } from "../components/ElegirTirada";
import { TarjetaPublicacion } from "../components/Publicacion";
import { CampoTexto } from "../components/TextoDiscord";
import { ElegirImagenes, SOLO_IMAGEN, UnaImagen } from "../components/Imagenes";
import { TextoPlegable } from "../components/TextoPlegable";
import { QuienHabla, usePnjsConFicha } from "../components/QuienHabla";
import { sinFormato } from "../lib/discordmd";
import { ResumenHilo } from "../components/ResumenHilo";
import { masReciente } from "../components/FilaHilo";
import { CabeceraCanal, ChipsCanales, useCanales } from "./Cronica";
import { decorar } from "./MasterHilo";
import { aNueva, CamposVotacion, votacionLista, votacionVacia, type CamposVot } from "../components/Votacion";
import { usePersonajesMaster } from "../lib/usarCampana";
import { campanaMaster } from "../lib/campana";

/* La crónica desde el biombo: arriba, los hilos abiertos (los que te
   esperan y los que esperan tiradas); debajo, los hilos de cada canal. Cada
   hilo se abre aparte (MasterHilo), con todo en orden y lo que se puede hacer. */

function EscribirMaster({ canal }: { canal: number }) {
  const qc = useQueryClient();
  // Narrador (null) o un PNJ con ficha; el PNJ habla (charla), el narrador narra.
  const [pnj, setPnj] = useState<string | null>(null);
  const pnjs = usePnjsConFicha();
  const autor = pnj ? nombrePj(pnjs.find((j) => j.id === pnj) ?? { nombre: "PNJ" }) : "Narrador";
  const [tipo, setTipo] = useState("narracion");
  const [texto, setTexto] = useState("");
  const [privado, setPrivado] = useState(false);
  const [tirada, setTirada] = useState<Eleccion>(sinTirada);
  const [imagenes, setImagenes] = useState<ImagenNueva[]>([]);
  // «🗳️ Votación»: la narración lleva la pregunta y las opciones (el texto es la introducción).
  const votacion = tipo === "votacion";
  const [vot, setVot] = useState<CamposVot>(votacionVacia);
  const jugadores = usePersonajesMaster();
  const enviar = useMutation({
    mutationFn: async () => {
      const id = votacion
        ? await crearVotacion(canal, null, aNueva(vot, texto))
        : await publicarComoMaster(canal, autor, tipo, texto.trim() || SOLO_IMAGEN, privado, tirada.que || null, extraNum(tirada), pnj);
      setTexto("");
      setTirada(sinTirada);
      if (votacion) { setVot(votacionVacia()); setTipo("narracion"); }
      for (const im of imagenes) await adjuntarImagenMaster(id, im);
    },
    onSuccess: () => setImagenes([]),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["cronica-master", canal] }); qc.invalidateQueries({ queryKey: ["votaciones-abiertas"] }); },
  });
  const falta = votacion ? !votacionLista(vot) : !texto.trim() && !imagenes.length;
  return (
    <form className="pagina escribir" onSubmit={(e) => { e.preventDefault(); if (!falta) enviar.mutate(); }}>
      <span className="etiqueta">Abrir un hilo nuevo</span>
      <div className="escribir-fila">
        {!votacion && <QuienHabla valor={pnj} cambiar={(x) => { setPnj(x); setTipo(x ? "charla" : "narracion"); }} />}
        <label>
          <span className="etiqueta">Qué es</span>
          <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {TIPOS_PUB.filter((t) => ["narracion", "charla", "pensamiento", "accion"].includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            {!pnj && <option value="votacion">🗳️ Votación</option>}
          </select>
        </label>
      </div>
      {!votacion && <ElegirTirada opciones={SIN_FICHA} valor={tirada} cambiar={setTirada} />}
      <CampoTexto placeholder={votacion ? "Lo que pasa antes de votar (opcional)" : "Lo que pasa…"} valor={texto} cambiar={setTexto} maxLength={votacion ? 2000 : undefined} />
      {votacion && <CamposVotacion valor={vot} cambiar={setVot} pjs={(jugadores.data ?? []).filter((j) => j.activo && !j.pnj)} notaVotantes="ninguno marcado: todos" />}
      <ElegirImagenes valor={imagenes} cambiar={setImagenes} />
      {!votacion && (
        <label className="casilla-linea">
          <input type="checkbox" checked={privado} onChange={(e) => setPrivado(e.target.checked)} /> Oculto (solo en el biombo)
        </label>
      )}
      <button className="boton" disabled={falta || enviar.isPending}>{enviar.isPending ? "Publicando…" : votacion ? "Abrir la votación" : "Publicar"}</button>
      {enviar.error && <p className="error">{enviar.error.message}</p>}
    </form>
  );
}

/** Las imágenes de los jugadores que esperan al máster: se aprueban (o no) aquí mismo. */
function PorAprobar({ nombreCanal }: { nombreCanal: (id: number) => string }) {
  const ims = useQuery({ queryKey: ["imagenes-por-aprobar"], queryFn: imagenesPorAprobar, refetchInterval: 30_000, staleTime: 0 });
  const lista = ims.data ?? [];
  if (!lista.length) return null;
  return (
    <section className="grupo-cola">
      <h2 className="titulo-claro">📷 Imágenes por aprobar <span className="globo">{lista.length}</span></h2>
      {lista.map((im) => {
        const p = im.publicaciones;
        return (
          <div key={im.id} className="pagina por-aprobar">
            <p className="por-aprobar-quien">
              <b>{p?.autor ?? "?"}</b> en #{nombreCanal(im.canal_id)} ·{" "}
              <Link to="/master/cronica/$hiloId" params={{ hiloId: String(p?.responde_a ?? im.publicacion_id) }}>ver el hilo</Link>
            </p>
            {p && p.texto !== SOLO_IMAGEN && <TextoPlegable className="tenue" texto={sinFormato(p.texto)} lineas={2} />}
            <UnaImagen im={im} />
          </div>
        );
      })}
    </section>
  );
}

/** Los hilos ya cerrados de un canal: aparte y plegados; se cargan al abrirlos. */
function Archivados({ canal, js }: { canal: number; js: Jugador[] }) {
  const [abierto, setAbierto] = useState(false);
  const hilos = useQuery({ queryKey: ["cronica-master", canal, "archivados"], queryFn: () => cronicaMaster(canal, true), enabled: abierto });
  return (
    <details className="pagina plegable archivados" onToggle={(e) => setAbierto((e.target as HTMLDetailsElement).open)}>
      <summary>
        <h2>Hilos archivados</h2>
        <span className="tenue">resueltos o cerrados</span>
      </summary>
      {hilos.isLoading && <p className="tenue">Cargando…</p>}
      {hilos.data?.length === 0 && <p className="tenue">Aún no se ha cerrado ningún hilo aquí.</p>}
      <div className="lista">
        {hilos.data?.slice().sort(masReciente).map((p) => <EnLista key={p.id} p={p} js={js} />)}
      </div>
    </details>
  );
}

/** Un hilo en una lista: la publicación que lo abre y su resumen, con el enlace. */
function EnLista({ p, js, canal }: { p: Publicacion; js: Jugador[]; canal?: string }) {
  const nombre = (id: string) => { const j = js.find((x) => x.id === id); return j ? nombrePj(j) : id; };
  return (
    <div className="con-quien">
      {canal && <span className="quien"># {canal}</span>}
      <TarjetaPublicacion
        p={decorar(p, js)}
        pie={<ResumenHilo p={p} nombres={nombre} a={{ to: "/master/cronica/$hiloId", params: { hiloId: String(p.id) } }} />}
      />
    </div>
  );
}

export function MasterCronica() {
  const { sesion, esMaster, comprobando } = useSesion();
  const { canales, activos, canal, elegir } = useCanales(campanaMaster());
  const jugadores = usePersonajesMaster(esMaster);
  const ids = activos.map((c) => c.id);
  const pendientes = useQuery({
    queryKey: ["pendientes-cronica", ids],
    queryFn: () => publicacionesPendientes(ids),
    enabled: esMaster && canales.isSuccess,
    refetchInterval: 30_000,
    staleTime: 0, // al entrar, siempre lo último (un jugador puede haber tirado hace un momento)
  });
  const hilos = useQuery({
    queryKey: ["cronica-master", canal?.id],
    queryFn: () => cronicaMaster(canal!.id),
    enabled: esMaster && !!canal,
    refetchInterval: 30_000,
    staleTime: 0,
  });

  if (comprobando) return <main className="pantalla"><p className="tenue-claro">Comprobando…</p></main>;
  if (!sesion || !esMaster) return <Navigate to="/master" />;

  const js = jugadores.data ?? [];
  const nombreCanal = (id: number) => activos.find((c) => c.id === id)?.nombre ?? "?";
  const abiertas = pendientes.data ?? [];
  const teToca = abiertas.filter((p) => p.estado === "pendiente");
  const esperan = abiertas.filter((p) => p.estado === "espera");
  const nombre = (id: string) => { const j = js.find((x) => x.id === id); return j ? nombrePj(j) : id; };
  const grupos: [string, Publicacion[]][] = [];
  const publicas = teToca.filter((p) => !p.privado);
  if (publicas.length) grupos.push(["🌐 En público", publicas]);
  for (const p of teToca.filter((x) => x.privado)) {
    const quien = (p.participantes ?? []).map((x) => nombre(x.id)).sort().join(" y ") || p.autor;
    const titulo = `🔒 ${quien}`;
    const g = grupos.find(([t]) => t === titulo);
    if (g) g[1].push(p);
    else grupos.push([titulo, [p]]);
  }

  return (
    <main className="pantalla">
      <header className="cabecera">
        <Link to="/master" className="enlace-tenue">← Biombo</Link>
        <h1>Crónica</h1>
        <p className="sub">
          {teToca.length ? `${teToca.length} ${teToca.length === 1 ? "hilo te espera" : "hilos te esperan"}` : "Ningún hilo te espera"}
          {esperan.length ? ` · ${esperan.length} ${esperan.length === 1 ? "espera" : "esperan"} tiradas` : ""}.
        </p>
      </header>

      <PorAprobar nombreCanal={nombreCanal} />

      {/* Lo que te espera, desglosado: lo público por un lado y lo privado de cada PJ (o pareja). */}
      {grupos.map(([titulo, lista]) => (
        <section key={titulo} className="grupo-cola">
          <h2 className="titulo-claro">{titulo} <span className="globo">{lista.length}</span></h2>
          {lista.map((p) => <EnLista key={p.id} p={p} js={js} canal={nombreCanal(p.canal_id)} />)}
        </section>
      ))}
      {esperan.length > 0 && (
        <details className="pagina plegable">
          <summary>
            <h2>Esperan tiradas</h2>
            <span className="tenue">{esperan.length}</span>
          </summary>
          <div className="lista">
            {esperan.map((p) => <EnLista key={p.id} p={p} js={js} canal={nombreCanal(p.canal_id)} />)}
          </div>
        </details>
      )}

      {activos.length === 0 && (
        <p className="tenue-claro">No hay canales. Créalos en <Link to="/master/ajustes" className="enlace-tenue">Configuración</Link>.</p>
      )}
      <ChipsCanales activos={activos} canal={canal} elegir={elegir} contar={(id) => teToca.filter((p) => p.canal_id === id).length} />
      {canal && (
        <>
          <CabeceraCanal canal={canal} />
          {hilos.isLoading && <p className="tenue-claro">Cargando…</p>}
          {hilos.data?.length === 0 && <p className="tenue-claro">No hay hilos abiertos aquí.</p>}
          {hilos.data?.slice().sort(masReciente).map((p) => <EnLista key={p.id} p={p} js={js} />)}
          <EscribirMaster canal={canal.id} />
          <Archivados key={canal.id} canal={canal.id} js={js} />
        </>
      )}
    </main>
  );
}
