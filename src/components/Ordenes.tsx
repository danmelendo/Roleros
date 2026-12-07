import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { misOrdenes, ponerOrdenes } from "../lib/api";
import { haceCuanto } from "../lib/formato";
import { nubeConfigurada } from "../lib/supabase";
import { CampoTexto, TextoDiscord } from "./TextoDiscord";

/* Órdenes permanentes: cómo quiere el jugador que actúe su personaje si no llega
   a contestar a tiempo. Las lee el máster cuando vence el plazo de un hilo. */

const PISTA = "Si no llego a tiempo…\n- En combate: me quedo atrás y ayudo al que esté peor.\n- Si hay que negociar, que hable otro.\n- No acepto ningún trato sin consultarlo con el grupo.";

export function OrdenesPermanentes({ jugadorId }: { jugadorId: string }) {
  const qc = useQueryClient();
  const ordenes = useQuery({ queryKey: ["ordenes", jugadorId], queryFn: () => misOrdenes(jugadorId), enabled: nubeConfigurada });
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const guardar = useMutation({
    mutationFn: () => ponerOrdenes(jugadorId, texto),
    onSuccess: () => { setEditando(false); qc.invalidateQueries({ queryKey: ["ordenes", jugadorId] }); },
  });
  const actual = ordenes.data?.texto ?? "";

  return (
    <section className="pagina ordenes">
      <h2>Órdenes permanentes</h2>
      {editando ? (
        <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
          <CampoTexto etiqueta="Qué hace tu personaje si no llegas a tiempo" valor={texto} cambiar={setTexto} rows={6} maxLength={2000} placeholder={PISTA} />
          {guardar.error && <p className="error">{guardar.error.message}</p>}
          <div className="fila acciones-pie">
            <span />
            <div className="fila">
              <button type="button" className="boton chico secundario" onClick={() => setEditando(false)}>Cancelar</button>
              <button className="boton chico" disabled={guardar.isPending || texto === actual}>{guardar.isPending ? "Guardando…" : "Guardar"}</button>
            </div>
          </div>
        </form>
      ) : (
        <>
          {actual ? <TextoDiscord texto={actual} /> : (
            <p className="nota">Si un hilo te espera y se pasa el plazo, el máster puede seguir sin ti. Déjale dicho cómo actúa tu personaje y lo llevará como tú quieras.</p>
          )}
          <div className="fila acciones-pie">
            {ordenes.data?.updated_at && actual ? <span className="etiqueta">Cambiadas {haceCuanto(ordenes.data.updated_at)}</span> : <span />}
            <button type="button" className="boton chico secundario" onClick={() => { setTexto(actual); setEditando(true); }}>
              {actual ? "Cambiar" : "Escribirlas"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
