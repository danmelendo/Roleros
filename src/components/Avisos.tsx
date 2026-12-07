import { useEffect, useState } from "react";
import { activarPushJugador, activarPushMaster, estadoPush, type EstadoPush } from "../lib/push";

/** Para activar las notificaciones push en este móvil (de un jugador o del máster). Una vez activadas, desaparece. */
export function Avisos({ jugadorId, master }: { jugadorId?: string; master?: boolean }) {
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { estadoPush().then(setEstado).catch(() => setEstado("no-soportado")); }, []);
  // Ya activados en este móvil: no hace falta recordarlo (se quitan desde los ajustes del navegador).
  if (!estado || estado === "no-soportado" || estado === "activo") return null;

  const activar = async () => {
    setOcupado(true);
    setError(null);
    try {
      if (master) await activarPushMaster();
      else if (jugadorId) await activarPushJugador(jugadorId);
      setEstado(await estadoPush());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="pagina avisos-push">
      {estado === "instalar-primero" && <p className="nota">🔔 Para recibir avisos en el iPhone, instala la app en la pantalla de inicio (Compartir → Añadir a pantalla de inicio) y ábrela desde allí.</p>}
      {estado === "denegado" && <p className="nota">🔕 Este móvil tiene los avisos bloqueados para la app. Actívalos en los ajustes del navegador.</p>}
      {estado === "inactivo" && (
        <div className="fila">
          <span>{master ? "🔕 ¿Avisos cuando algo te espere?" : "🔕 ¿Avisos cuando el máster te conteste o te pida tirar?"}</span>
          <button className="boton chico secundario" disabled={ocupado} onClick={activar}>Activar</button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
