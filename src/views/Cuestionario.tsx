import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { enviarRespuesta, listarJugadores, listarPreguntas, misRespuestas, type Pregunta } from "../lib/api";
import { nubeConfigurada } from "../lib/supabase";

function PreguntaCard({ jugadorId, p, guardada, suelta = false }: { jugadorId: string; p: Pregunta; guardada?: string; suelta?: boolean }) {
  const qc = useQueryClient();
  // La caja es solo para texto libre: si la respuesta guardada es una opción, empieza vacía.
  const [texto, setTexto] = useState(guardada && !p.opciones.includes(guardada) ? guardada : "");
  const enviar = useMutation({
    mutationFn: (r: string) => enviarRespuesta(jugadorId, p.id, r),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["respuestas", jugadorId] });
      qc.invalidateQueries({ queryKey: ["ficha", jugadorId] }); // la ficha se abre al completar el cuestionario
    },
  });
  const conOpciones = p.opciones.length > 0;

  return (
    <section className={suelta ? "pregunta-suelta" : "tarjeta"}>
      <h2 className="pregunta">{p.texto}</h2>
      {conOpciones && (
        <div className="lista">
          {p.opciones.map((o) => (
            <button
              key={o}
              className={`boton opcion ${guardada === o ? "elegida" : ""}`}
              disabled={enviar.isPending}
              onClick={() => {
                setTexto("");
                enviar.mutate(o);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      {(!conOpciones || p.libre) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (texto.trim()) enviar.mutate(texto.trim());
          }}
        >
          <textarea
            className="campo"
            rows={3}
            maxLength={2000}
            placeholder={conOpciones ? "…o cuéntalo con tus palabras" : "Tu respuesta"}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <button className="boton" disabled={enviar.isPending || !texto.trim() || texto.trim() === guardada}>
            {enviar.isPending ? "Guardando…" : guardada ? "Cambiar respuesta" : "Responder"}
          </button>
        </form>
      )}
      {guardada && !enviar.isPending && <p className="ok">✓ Respondida</p>}
      {enviar.error && <p className="error">{enviar.error.message}</p>}
    </section>
  );
}

/** Las preguntas de la campaña del jugador y sus respuestas (las listas ya las ha pedido JugadorLayout). */
function usePreguntas(jugadorId: string) {
  const jugadores = useQuery({ queryKey: ["jugadores"], queryFn: listarJugadores, enabled: nubeConfigurada });
  const campanaId = jugadores.data?.find((j) => j.id === jugadorId)?.campana_id;
  const preguntas = useQuery({
    queryKey: ["preguntas", campanaId],
    queryFn: () => listarPreguntas(campanaId!),
    enabled: nubeConfigurada && !!campanaId,
  });
  const respuestas = useQuery({
    queryKey: ["respuestas", jugadorId],
    queryFn: () => misRespuestas(jugadorId),
    enabled: nubeConfigurada,
  });
  const porPregunta = new Map(respuestas.data?.map((r) => [r.pregunta_id, r.respuesta]));
  const total = preguntas.data?.length ?? 0;
  const hechas = preguntas.data?.filter((p) => porPregunta.has(p.id)).length ?? 0;
  return { preguntas, respuestas, porPregunta, total, hechas };
}

/** Al final de la ficha: el cuestionario ya respondido, plegado, para releerlo o cambiar respuestas. */
export function CuestionarioFicha({ jugadorId }: { jugadorId: string }) {
  const { preguntas, respuestas, porPregunta, total, hechas } = usePreguntas(jugadorId);
  if (!total || !respuestas.isSuccess) return null;
  return (
    <details className="pagina plegable">
      <summary>
        <h2>Cuestionario</h2>
        <span className="nota">{hechas} de {total}</span>
      </summary>
      <p className="nota">Tus respuestas. Puedes cambiar cualquiera hasta que empiece la partida.</p>
      {preguntas.data!.map((p) => <PreguntaCard key={p.id} jugadorId={jugadorId} p={p} guardada={porPregunta.get(p.id)} suelta />)}
    </details>
  );
}

export function Cuestionario() {
  const { jugadorId } = useParams({ from: "/j/$jugadorId" });
  const { preguntas, respuestas, porPregunta, total, hechas } = usePreguntas(jugadorId);

  return (
    <>
      <div className="intro">
        <p className="sub">No hay respuestas buenas ni malas. Responde como lo harías tú.</p>
        {total > 0 && respuestas.isSuccess && (
          <p className="progreso">
            {hechas} de {total} respondidas
            <span className="barra"><span style={{ width: `${(hechas / total) * 100}%` }} /></span>
          </p>
        )}
      </div>
      {preguntas.isLoading && <p className="tenue-claro">Cargando…</p>}
      {preguntas.data?.length === 0 && <p className="tenue-claro">Todavía no hay preguntas.</p>}
      {respuestas.isSuccess &&
        preguntas.data?.map((p) => (
          <PreguntaCard key={p.id} jugadorId={jugadorId} p={p} guardada={porPregunta.get(p.id)} />
        ))}
      {total > 0 && hechas === total && (
        <section className="tarjeta final">
          <h2>¡Listo!</h2>
          <p className="tenue">El máster ya tiene tus respuestas. Ya puedes moverte por el resto de pestañas. Tus respuestas quedan al final de la ficha, y puedes cambiar cualquiera hasta que empiece la partida.</p>
        </section>
      )}
    </>
  );
}
