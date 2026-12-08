import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { deBaja, fichasDe, listarCampanas, listarJugadores, listarPreguntas, resumenMaster, type Jugador } from "../lib/api";
import { campanaBiombo, guardarCampanaBiombo } from "../lib/campana";
import { oro } from "../lib/formato";
import { useSesion } from "../lib/sesion";
import { supabase } from "../lib/supabase";
import { Retrato } from "../components/Retrato";

// Lo de jugar por escrito (crónica, ritmo, tiempo libre…), solo si la campaña lo usa.
const Pendientes = lazy(() => import("./BiomboEscrito").then((m) => ({ default: m.Pendientes })));
const Baldosas = lazy(() => import("./BiomboEscrito").then((m) => ({ default: m.Baldosas })));

/* Supabase Auth exige correo. El máster entra con un nombre corto ("Dan")
   que se traduce a <nombre>@roleros.local; un correo completo también vale. */
const aCorreo = (usuario: string) => {
  const u = usuario.trim().toLowerCase();
  return u.includes("@") ? u : `${u}@roleros.local`;
};

function Login() {
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);

  return (
    <form
      className="tarjeta"
      onSubmit={async (e) => {
        e.preventDefault();
        setEntrando(true);
        setError(null);
        const { error } = await supabase.auth.signInWithPassword({ email: aCorreo(usuario), password: clave });
        setEntrando(false);
        if (error) setError(error.message === "Invalid login credentials" ? "Usuario o contraseña incorrectos" : error.message);
      }}
    >
      <h2>Entrar como máster</h2>
      <input className="campo" type="text" autoCapitalize="none" autoComplete="username" placeholder="Usuario" value={usuario} onChange={(e) => setUsuario(e.target.value)} />
      <input className="campo" type="password" autoComplete="current-password" placeholder="Contraseña" value={clave} onChange={(e) => setClave(e.target.value)} />
      <button className="boton" disabled={entrando || !usuario.trim() || !clave}>{entrando ? "Entrando…" : "Entrar"}</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

export function Master() {
  const { sesion, esMaster, comprobando } = useSesion();
  const qc = useQueryClient();
  const campanas = useQuery({ queryKey: ["campanas"], queryFn: listarCampanas, enabled: esMaster });
  const [elegida, setElegida] = useState<string | null>(campanaBiombo);
  // La del biombo: la última elegida aquí o, si no, la primera abierta.
  const campana = campanas.data?.find((c) => c.id === elegida) ?? campanas.data?.find((c) => c.activa) ?? campanas.data?.[0];
  const campanaId = campana?.id;
  // Se guarda también la elegida por defecto: la mesa de combate y las acciones la leen.
  useEffect(() => {
    if (campanaId && campanaId !== campanaBiombo()) guardarCampanaBiombo(campanaId);
  }, [campanaId]);
  const elegir = (id: string) => {
    guardarCampanaBiombo(id);
    setElegida(id);
    // Crónica, ritmo, tiempo libre… leen la campaña del biombo al pedir los datos.
    qc.invalidateQueries();
  };

  const todos = useQuery({ queryKey: ["jugadores"], queryFn: listarJugadores, enabled: esMaster });
  const deCampana = todos.data?.filter((j) => j.campana_id === campanaId);
  const resumen = useQuery({ queryKey: ["resumen-master"], queryFn: resumenMaster, enabled: esMaster, refetchInterval: 60_000 });
  const pendientes = (deCampana ?? []).reduce((n, j) => n + (resumen.data?.[j.id]?.pendientes ?? 0), 0);
  const preguntas = useQuery({
    queryKey: ["preguntas", campanaId],
    queryFn: () => listarPreguntas(campanaId!),
    enabled: esMaster && !!campanaId,
  });
  // De baja: personas sin ninguna ficha activa (las guardadas de alguien de alta no cuentan).
  const nDeBaja = new Set((deCampana ?? []).filter((j) => deBaja(j, deCampana ?? [])).map((j) => j.persona)).size;
  const pnjs = (deCampana ?? []).filter((j) => j.activo && j.pnj);
  const [verPnjs, setVerPnjs] = useState(false);

  // Tarjeta de un jugador (o de una ficha de PNJ).
  const tarjeta = (j: Jugador) => {
    const r = resumen.data?.[j.id];
    const pj = r?.nombre ? `${r.nombre}${r.clase ? `, ${r.clase}` : ""}${r.nivel ? ` ${r.nivel}` : ""}` : "Sin ficha";
    const estado = r?.asignada === undefined ? "" : r.asignada ? " · asignada" : " · sin asignar";
    const otras = fichasDe(j, deCampana ?? []).length - 1;
    return (
      <Link key={j.id} to="/master/$jugadorId" params={{ jugadorId: j.id }} className="pagina jugador con-retrato" style={{ borderLeftColor: j.color ?? undefined }}>
        <Retrato jugadorId={j.id} />
        <span className="jugador-datos">
          <span className="fila">
            <span className="jugador-nombre">{j.nombre}</span>
            {!!r?.pendientes && <span className="globo" title="Acciones por responder">{r.pendientes}</span>}
          </span>
          <span className="jugador-pj">{pj}{estado}</span>
          <span className="jugador-meta">
            {oro(j.oro)}
            {!!preguntas.data?.length && !j.pnj && ` · Cuestionario ${r?.respuestas ?? 0}/${preguntas.data.length}`}
            {otras > 0 && ` · ${otras} ${otras === 1 ? "ficha guardada" : "fichas guardadas"}`}
          </span>
        </span>
      </Link>
    );
  };

  return (
    <main className="pantalla">
      <header className="cabecera fila">
        <div>
          <Link to="/" className="enlace-tenue">← Inicio</Link>
          <h1>Biombo</h1>
        </div>
        {sesion && (
          <button className="boton chico claro" onClick={async () => { await supabase.auth.signOut(); qc.clear(); }}>
            Salir
          </button>
        )}
      </header>

      {comprobando && <p className="tenue-claro">Comprobando…</p>}
      {!comprobando && !sesion && <Login />}
      {!comprobando && sesion && !esMaster && (
        <p className="error-claro">Esta cuenta no es de máster. Añádela a la tabla <code>masters</code>.</p>
      )}

      {esMaster && campanas.data && campanas.data.length > 1 && (
        <section className="pagina">
          <div className="chips" role="radiogroup" aria-label="Campaña">
            {campanas.data.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={c.id === campanaId}
                className={`chip ${c.id === campanaId ? "activo" : ""}`}
                onClick={() => elegir(c.id)}
              >
                {c.nombre}{c.activa ? "" : " (cerrada)"}
              </button>
            ))}
          </div>
          <p className="nota">Todo el biombo (jugadores, acciones, crónica y mesa de combate) es de la campaña elegida.</p>
        </section>
      )}

      {esMaster && campana && (
        <>
          {/* Arriba, solo lo que pide algo. */}
          {campana.asincrona && (
            <Suspense fallback={null}>
              <Pendientes campana={campana.id} />
            </Suspense>
          )}
          {/* Con crónica, las acciones entre sesiones sobran (el jugador ya no tiene la pestaña):
              solo sale si quedara alguna por responder. */}
          {(!campana.asincrona || pendientes > 0) && (
            <Link to="/master/acciones" className={`pagina contador ${pendientes ? "hay" : ""}`}>
              <span className="contador-num">{pendientes}</span>
              <span>
                <span className="jugador-nombre">Acciones entre sesiones</span>
                <span className="jugador-meta">
                  {pendientes === 0 ? "Nada por responder" : pendientes === 1 ? "1 acción por responder" : `${pendientes} acciones por responder`}
                </span>
              </span>
            </Link>
          )}

          <h2 className="reglas-campo-titulo">Fichas</h2>
          <div className="lista">
            {deCampana?.filter((j) => j.activo && !j.pnj).map(tarjeta)}
          </div>

          {/* Las fichas de PNJ: fuera de la lista de jugadores, tras su botón. */}
          {pnjs.length > 0 && (
            <>
              <button type="button" className={`pagina contador boton-pnjs ${verPnjs ? "abierto" : ""}`} aria-expanded={verPnjs} onClick={() => setVerPnjs((v) => !v)}>
                <span className="contador-num">🎭</span>
                <span>
                  <span className="jugador-nombre">PNJs</span>
                  <span className="jugador-meta">{pnjs.length} {pnjs.length === 1 ? "ficha" : "fichas"} · {verPnjs ? "toca para plegar" : "toca para verlas"}</span>
                </span>
              </button>
              {verPnjs && <div className="lista">{pnjs.map(tarjeta)}</div>}
            </>
          )}

          {/* El resto, en baldosas: se entra cuando hace falta. */}
          <h2 className="reglas-campo-titulo">La campaña</h2>
          <nav className="despacho-rejilla" aria-label="La campaña">
            <Link to="/master/combate" className="pagina baldosa">
              <span className="baldosa-cabeza"><span aria-hidden="true">⚔</span> Mesa de combate</span>
              <span className="jugador-meta">Iniciativa, PG, estados y conjuros · mejor en el portátil</span>
            </Link>
            {campana.asincrona && (
              <Suspense fallback={null}>
                <Baldosas campana={campana.id} />
              </Suspense>
            )}
          </nav>

          <Link to="/master/ajustes" className="pagina contador ajustes-enlace">
            <span className="contador-num">⚙</span>
            <span>
              <span className="jugador-nombre">Configuración</span>
              <span className="jugador-meta">
                {[campana.asincrona ? "Por escrito" : "Solo en mesa", campana.ficha_secreta ? "ficha secreta" : "ficha a la vista", campana.asincrona ? "canales" : "", "añadir jugadores", `de baja${nDeBaja ? ` (${nDeBaja})` : ""}`].filter(Boolean).join(" · ")}
              </span>
            </span>
          </Link>
        </>
      )}
    </main>
  );
}
