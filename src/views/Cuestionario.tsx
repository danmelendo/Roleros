import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { enviarRespuesta, listarJugadores, listarPreguntas, misRespuestas, type Pregunta } from "../lib/api";
import { nubeConfigurada } from "../lib/supabase";

function PreguntaCard({ jugadorId, p, guardada }: { jugadorId: string; p: Pregunta; guardada?: string }) {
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
    <section className="tarjeta">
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

export function Cuestionario() {
  const { jugadorId } = useParams({ from: "/j/$jugadorId" });
  // Las preguntas son las de la campaña del jugador (la lista ya la ha pedido JugadorLayout).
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
          <p className="tenue">El máster ya tiene tus respuestas. Ya puedes moverte por el resto de pestañas, y cambiar cualquier respuesta hasta que empiece la partida.</p>
        </section>
      )}
    </>
  );
}
