import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { conocidos, fichaPrincipal, fichaRevelada, listarCampanas, listarJugadores, listarPreguntas, marcarVisto, misAcciones, misAvisos, misHilos, misRespuestas } from "../lib/api";
import { guardarJugador } from "../lib/jugador";
import { guardarCampana } from "../lib/campana";
import { nubeConfigurada } from "../lib/supabase";
import { hiloNuevo } from "../lib/vistos";
import { gentePorVer } from "../lib/gente";
import { Retrato } from "../components/Retrato";
import { AvisoInstalar } from "../components/AvisoInstalar";
import { CapaTirada } from "../components/TiradaAnimada";
import { VisorImagenes } from "../components/Imagenes";
import { AvisoTiempoLibre } from "../components/AvisoTiempoLibre";
import { AvisoVotacion } from "../components/Votacion";

/* Cuándo vio el jugador sus acciones por última vez: para el punto rojo de
   "el máster te ha contestado". Por móvil, en localStorage. */
const claveVistas = (id: string) => `roleros:acciones-vistas:${id}`;
export function marcarAccionesVistas(id: string) {
  try { localStorage.setItem(claveVistas(id), new Date().toISOString()); } catch { /* sin almacenamiento */ }
}
function accionesVistas(id: string): string {
  try { return localStorage.getItem(claveVistas(id)) ?? ""; } catch { return ""; }
}

/* Lo mismo para la crónica: cuándo la miró por última vez. */
const claveCronica = (id: string) => `roleros:cronica-vista:${id}`;
export function marcarCronicaVista(id: string) {
  try { localStorage.setItem(claveCronica(id), new Date().toISOString()); } catch { /* sin almacenamiento */ }
}
function cronicaVista(id: string): string {
  try { return localStorage.getItem(claveCronica(id)) ?? ""; } catch { return ""; }
}

export function JugadorLayout() {
  const { jugadorId } = useParams({ from: "/j/$jugadorId" });
  const navigate = useNavigate();
  const { pathname } = useLocation(); // re-render al cambiar de pestaña (recalcula el punto)

  const jugadores = useQuery({ queryKey: ["jugadores"], queryFn: listarJugadores, enabled: nubeConfigurada });
  const ficha = useQuery({
    queryKey: ["ficha", jugadorId],
    queryFn: () => fichaRevelada(jugadorId),
    enabled: nubeConfigurada,
    refetchInterval: 60_000, // lo que revele el máster aparece solo
  });
  const acciones = useQuery({
    queryKey: ["acciones", jugadorId],
    queryFn: () => misAcciones(jugadorId),
    enabled: nubeConfigurada,
    refetchInterval: 60_000,
  });

  const yo = jugadores.data?.find((j) => j.id === jugadorId);
  const campanaId = yo?.campana_id;
  const campanas = useQuery({ queryKey: ["campanas"], queryFn: listarCampanas, enabled: nubeConfigurada });
  // Campaña que juega también por escrito: crónica, Quién es quién, tiempo libre, votaciones y reglas.
  const escrito = !!campanas.data?.find((c) => c.id === campanaId)?.asincrona;

  const avisos = useQuery({
    queryKey: ["avisos", jugadorId],
    queryFn: () => misAvisos(jugadorId),
    enabled: nubeConfigurada && escrito,
    refetchInterval: 30_000,
    staleTime: 0,
  });
  // Los hilos en los que participa: si en alguno hay algo de otro sin ver, punto en la Crónica.
  const hilos = useQuery({
    queryKey: ["mis-hilos", jugadorId],
    queryFn: () => misHilos(jugadorId),
    enabled: nubeConfigurada && escrito,
    refetchInterval: 30_000,
    staleTime: 0,
  });
  // Quién es quién: punto en «Gente» si hay alguien nuevo o una nota de otro sin ver.
  const gente = useQuery({ queryKey: ["conocidos", jugadorId], queryFn: () => conocidos(jugadorId), enabled: nubeConfigurada && escrito, refetchInterval: 120_000 });

  // Que el máster sepa cuándo entró por última vez (al abrir y al volver a la app).
  useEffect(() => {
    if (!nubeConfigurada || !escrito) return;
    const visto = () => { if (document.visibilityState === "visible") marcarVisto(jugadorId).catch(() => {}); };
    visto();
    document.addEventListener("visibilitychange", visto);
    return () => document.removeEventListener("visibilitychange", visto);
  }, [jugadorId, escrito]);
  // Al volver a la portada ("Cambiar"), que salgan los jugadores de su campaña.
  useEffect(() => {
    if (campanaId) guardarCampana(campanaId);
  }, [campanaId]);

  /* Hasta acabar el cuestionario de su campaña no hay nada más: ni pestañas, ni retrato.
     (La ficha, además, la cierra el servidor en get_ficha_revelada.) */
  const preguntas = useQuery({
    queryKey: ["preguntas", campanaId],
    queryFn: () => listarPreguntas(campanaId!),
    enabled: nubeConfigurada && !!campanaId,
  });
  const respuestas = useQuery({ queryKey: ["respuestas", jugadorId], queryFn: () => misRespuestas(jugadorId), enabled: nubeConfigurada });
  const sabido = !nubeConfigurada || (preguntas.isSuccess && respuestas.isSuccess);
  const completo = !nubeConfigurada || (sabido && preguntas.data!.every((p) => respuestas.data!.some((r) => r.pregunta_id === p.id)));
  const enCuestionario = pathname.endsWith("/cuestionario");
  // Solo dentro de /j/<id>: al pulsar "Cambiar" la ruta pasa a "/" un instante
  // antes de desmontar esto, y sin la comprobación devolvía al cuestionario.
  const dentro = pathname.startsWith(`/j/${jugadorId}`);
  useEffect(() => {
    if (dentro && sabido && !completo && !enCuestionario) navigate({ to: "/j/$jugadorId/cuestionario", params: { jugadorId }, replace: true });
  }, [dentro, sabido, completo, enCuestionario, jugadorId, navigate]);

  // Ficha que ya no está activa: si el máster ha hecho principal otra de la misma persona,
  // a esa; si está de baja (o el id ya no existe), a la portada a elegir otra vez.
  const desconocido = jugadores.isSuccess && !yo;
  useEffect(() => {
    if (!desconocido || !dentro) return;
    let vivo = true;
    fichaPrincipal(jugadorId)
      .catch(() => null)
      .then((otra) => {
        if (!vivo) return;
        const sigue = otra && jugadores.data?.some((j) => j.id === otra) ? otra : null;
        guardarJugador(sigue);
        if (sigue) navigate({ to: "/j/$jugadorId", params: { jugadorId: sigue }, replace: true });
        else navigate({ to: "/", replace: true });
      });
    return () => { vivo = false; };
  }, [desconocido, dentro, jugadorId, jugadores.data, navigate]);
  const nombre = typeof ficha.data?.nombre === "string" && ficha.data.nombre ? ficha.data.nombre : null;
  const enAcciones = pathname.endsWith("/acciones");
  const vistas = accionesVistas(jugadorId);
  const contestadas = !enAcciones && (acciones.data ?? []).some((a) => a.resuelta_at && a.resuelta_at > vistas);
  // Crónica: te piden una tirada (hasta que la tires), hay algo nuevo de otro en uno de tus hilos
  // (hasta que lo abras) o el máster te ha cerrado algo desde la última vez.
  const enCronica = pathname.endsWith("/cronica");
  const porTirar = avisos.data?.tiradas ?? 0;
  const novedad = (hilos.data ?? []).some((h) => hiloNuevo(jugadorId, h));
  const enCronicaPunto = porTirar > 0 || novedad || (!enCronica && !!avisos.data?.resuelta_at && avisos.data.resuelta_at > cronicaVista(jugadorId));

  const pestanas = [
    { to: "/j/$jugadorId", nombre: "Ficha", exacta: true },
    { to: "/j/$jugadorId/petate", nombre: "Petate" },
    { to: "/j/$jugadorId/cronica", nombre: "Crónica", punto: enCronicaPunto, escrito: true },
    { to: "/j/$jugadorId/acciones", nombre: "Acciones", punto: contestadas, mesa: true },
    { to: "/j/$jugadorId/gente", nombre: "Gente", punto: !pathname.endsWith("/gente") && gentePorVer(jugadorId, gente.data ?? []), escrito: true },
    { to: "/j/$jugadorId/diario", nombre: "Diario" },
  ] as const;
  /* Una campaña que no juega por escrito no tiene Crónica ni Gente; una que sí, no tiene
     Acciones (la crónica las sustituye; la ruta sigue para los avisos antiguos). El
     cuestionario no tiene pestaña: va al final de la ficha. */
  const visible = (p: (typeof pestanas)[number]) => ("escrito" in p ? escrito : "mesa" in p ? !escrito : true);
  const aviso = (to: string) => (to.endsWith("/gente") ? "novedades en Quién es quién" : to.endsWith("/cronica") && porTirar ? "el máster te pide una tirada" : "respuesta nueva");

  return (
    <main className="pantalla">
      {escrito && <CapaTirada />}
      <header className="cabecera fila">
        <div className="quien-soy">
          {completo && <Retrato jugadorId={jugadorId} editable />}
          <div>
            <p className="sub">{yo?.nombre ?? "…"}</p>
            <h1 className={nombre ? "" : "desconocido"}>{nombre ?? "¿Quién eres?"}</h1>
          </div>
        </div>
        <div className="cabecera-botones">
          {/* Las reglas, aquí arriba (sin ocupar una pestaña). */}
          {completo && escrito && <Link to="/j/$jugadorId/reglas" params={{ jugadorId }} className="boton chico claro" activeProps={{ className: "activa" }}>📜 Reglas</Link>}
          <button
            className="boton chico claro"
            onClick={() => {
              guardarJugador(null);
              navigate({ to: "/" });
            }}
          >
            Cambiar
          </button>
        </div>
      </header>

      {!sabido && <p className="tenue-claro">Cargando…</p>}
      {sabido && !completo && enCuestionario && <Outlet />}

      {completo && (
        <>
          <nav className="pestanas" aria-label="Secciones">
            {pestanas.filter(visible).map((p) => (
              <Link
                key={p.to}
                to={p.to}
                params={{ jugadorId }}
                className="pestana"
                activeProps={{ className: "activa" }}
                activeOptions={{ exact: "exacta" in p && p.exacta }}
              >
                {p.nombre}
                {"punto" in p && p.punto && <span className="punto" aria-label={aviso(p.to)} />}
              </Link>
            ))}
          </nav>
          <AvisoInstalar />
          {escrito && <AvisoTiempoLibre jugadorId={jugadorId} />}
          {escrito && <AvisoVotacion jugadorId={jugadorId} />}
          <VisorImagenes.Provider value={jugadorId}>
            <Outlet />
          </VisorImagenes.Provider>
        </>
      )}
    </main>
  );
}
