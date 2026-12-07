import { useQuery } from "@tanstack/react-query";
import general from "../assets/fondos/general.webp";
import { fondoCanal } from "../lib/api";
import { useFondoPedido } from "../lib/fondo";
import { nubeConfigurada } from "../lib/supabase";

/* La imagen de fondo a pantalla completa, fija detrás de todo y oscurecida
   para que se lea lo de encima. La general va con la app; la de cada canal de
   la crónica la sube el máster (Configuración). Cambia con un fundido.
   Un div fijo y no background-attachment: fixed, que iOS no respeta. */

/** Qué franja se ve en un móvil en vertical (background-position): el castillo y el puente. */
const FOCO_GENERAL = "72% 40%";

export function Fondo() {
  const p = useFondoPedido();
  const delCanal = useQuery({
    queryKey: ["fondo-canal", p?.canal, p?.v],
    queryFn: () => fondoCanal(p!.canal),
    enabled: nubeConfigurada && !!p,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
  });
  const propio = p && delCanal.data ? delCanal.data : null;
  return (
    <div className="fondo" aria-hidden="true">
      <div
        key={propio ? `${p!.canal}-${p!.v}` : "general"}
        className="fondo-imagen"
        style={{ backgroundImage: `url(${propio ?? general})`, backgroundPosition: propio ? "50% 40%" : FOCO_GENERAL }}
      />
      <div className="fondo-niebla" />
    </div>
  );
}
