import { useQuery } from "@tanstack/react-query";
import { jugadoresDe, listarCampanas, listarJugadores, listarPnjs, type Campana } from "./api";
import { campanaMaster } from "./campana";
import { nubeConfigurada } from "./supabase";

/* La campaña con la que trabaja cada pantalla: la del jugador (la de su fila
   en `jugadores`) o, en el biombo, la elegida allí (campanaMaster). */

/** La campaña del jugador. undefined mientras carga. */
export function useCampanaDe(jugadorId: string): { id?: string; campana?: Campana } {
  const js = useQuery({ queryKey: ["jugadores"], queryFn: listarJugadores, enabled: nubeConfigurada });
  const cs = useQuery({ queryKey: ["campanas"], queryFn: listarCampanas, enabled: nubeConfigurada });
  const id = js.data?.find((j) => j.id === jugadorId)?.campana_id;
  return { id, campana: cs.data?.find((c) => c.id === id) };
}

/** Los jugadores de una campaña con el nombre de su personaje (el de la crónica). */
export function usePersonajes(campana: string | undefined, activo = true) {
  return useQuery({
    queryKey: ["jugadores", campana],
    queryFn: () => jugadoresDe(campana!),
    enabled: nubeConfigurada && activo && !!campana,
  });
}

/** Los de la campaña del biombo. */
export const usePersonajesMaster = (activo = true) => usePersonajes(campanaMaster() || undefined, activo);

/** Los PNJ visibles de los canales de una campaña. */
export function usePnjs(campana: string | undefined) {
  return useQuery({ queryKey: ["pnjs", campana], queryFn: () => listarPnjs(campana!), enabled: nubeConfigurada && !!campana });
}
