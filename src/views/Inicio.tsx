import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { listarCampanas, listarJugadores } from "../lib/api";
import { campanaGuardada, guardarCampana } from "../lib/campana";
import { guardarJugador, jugadorGuardado } from "../lib/jugador";
import { nubeConfigurada } from "../lib/supabase";
import { AvisoInstalar } from "../components/AvisoInstalar";

/* Portada: primero la campaña y luego el jugador. Si solo hay una campaña
   activa, se salta la primera pregunta. */
export function Inicio() {
  const navigate = useNavigate();
  const campanas = useQuery({ queryKey: ["campanas"], queryFn: listarCampanas, enabled: nubeConfigurada });
  const jugadores = useQuery({ queryKey: ["jugadores"], queryFn: listarJugadores, enabled: nubeConfigurada });
  const [elegida, setElegida] = useState<string | null>(campanaGuardada);

  // Si este móvil ya eligió jugador, directo a su ficha.
  useEffect(() => {
    const id = jugadorGuardado();
    if (id) navigate({ to: "/j/$jugadorId", params: { jugadorId: id }, replace: true });
  }, [navigate]);

  const activas = campanas.data?.filter((c) => c.activa) ?? [];
  // Una campaña guardada que ya no existe (o está cerrada) cuenta como no elegida.
  const campana = activas.find((c) => c.id === elegida) ?? (activas.length === 1 ? activas[0] : undefined);
  const elegir = (id: string | null) => {
    guardarCampana(id);
    setElegida(id);
  };
  // Las fichas de PNJ, solo en el biombo.
  // Solo las fichas activas (las principales): en el móvil del máster también llegan las de baja y las guardadas.
  const deCampana = jugadores.data?.filter((j) => j.campana_id === campana?.id && j.activo && !j.pnj) ?? [];

  return (
    <main className="pantalla">
      <header className="cabecera inicio-cabecera">
        <h1 className="logo">Roleros</h1>
        {campana?.lema && <p className="sub">{campana.lema}</p>}
      </header>

      {campanas.isLoading && <p className="tenue-claro">Cargando…</p>}
      {campanas.error && <p className="error-claro">No se ha podido conectar: {campanas.error.message}</p>}

      {campanas.isSuccess && !campana && (
        <section className="tarjeta">
          <h2>¿Qué campaña?</h2>
          {activas.length === 0 && <p className="tenue">No hay ninguna campaña abierta.</p>}
          <div className="lista">
            {activas.map((c) => (
              <button key={c.id} className="boton grande" onClick={() => elegir(c.id)}>
                {c.nombre}
              </button>
            ))}
          </div>
        </section>
      )}

      {campana && (
        <section className="tarjeta">
          <p className="tenue campana-elegida">{campana.nombre}</p>
          <h2>¿Quién eres?</h2>
          {jugadores.isLoading && <p className="tenue">Cargando…</p>}
          {jugadores.error && <p className="error">No se ha podido conectar: {jugadores.error.message}</p>}
          {jugadores.isSuccess && deCampana.length === 0 && <p className="tenue">Todavía no hay jugadores en esta campaña.</p>}
          <div className="lista">
            {deCampana.map((j) => (
              <button
                key={j.id}
                className="boton grande"
                style={{ borderColor: j.color ?? undefined }}
                onClick={() => {
                  guardarJugador(j.id);
                  navigate({ to: "/j/$jugadorId", params: { jugadorId: j.id } });
                }}
              >
                {j.nombre}
              </button>
            ))}
          </div>
          {activas.length > 1 && (
            <button className="boton chico secundario" onClick={() => elegir(null)}>
              ← Otra campaña
            </button>
          )}
        </section>
      )}

      <AvisoInstalar />

      <footer className="pie">
        <Link to="/instalar" className="enlace-tenue">Instalar en el móvil</Link>
        <span className="pie-sep">·</span>
        <Link to="/master" className="enlace-tenue">Máster</Link>
      </footer>
    </main>
  );
}
