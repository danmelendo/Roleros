import { nombrePj, type Jugador } from "../lib/api";
import { usePersonajesMaster } from "../lib/usarCampana";

/** Los PNJ con ficha (jugadores.pnj) que siguen activos, por nombre. */
export function usePnjsConFicha(): Jugador[] {
  const js = usePersonajesMaster();
  return (js.data ?? []).filter((j) => j.pnj && j.activo).sort((a, b) => nombrePj(a).localeCompare(nombrePj(b), "es"));
}

/** Quién habla cuando escribe el máster: «Narrador» (null) o un PNJ con ficha (su id). */
export function QuienHabla({ valor, cambiar, etiqueta = "Quién habla" }: { valor: string | null; cambiar: (pnj: string | null) => void; etiqueta?: string }) {
  const pnjs = usePnjsConFicha();
  return (
    <label>
      <span className="etiqueta">{etiqueta}</span>
      <select className="campo" value={valor ?? ""} onChange={(e) => cambiar(e.target.value || null)}>
        <option value="">Narrador</option>
        {pnjs.length > 0 && (
          <optgroup label="PNJ">
            {pnjs.map((j) => <option key={j.id} value={j.id}>{nombrePj(j)}</option>)}
          </optgroup>
        )}
      </select>
    </label>
  );
}
