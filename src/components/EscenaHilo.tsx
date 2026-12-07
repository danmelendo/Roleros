import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { estadoHiloMaster, listaY, ponerEstadoHilo, type DatosEstadoHilo, type EstadoHilo } from "../lib/api";
import { haceCuanto } from "../lib/formato";
import { CampoTexto, TextoDiscord } from "./TextoDiscord";

/* La escena de un hilo, arriba del todo: dónde están, cuándo (día y hora de
   juego), quién está, tiempo y luz; y «Hasta ahora…», el resumen que fija el
   máster para quien se lo perdió. */

const vacia: DatosEstadoHilo = { lugar: "", momento: "", presentes: "", ambiente: "", resumen: "" };
const hayEscena = (e: Pick<EstadoHilo, "lugar" | "momento" | "presentes" | "ambiente">) => !!(e.lugar || e.momento || e.presentes || e.ambiente);

/** perdidos: cuántas respuestas no ha visto el jugador (el resumen sale abierto como «Lo que te perdiste»). */
export function EscenaVista({ e, perdidos = 0, seguir, pie }: { e: EstadoHilo; perdidos?: number; seguir?: () => void; pie?: React.ReactNode }) {
  if (!hayEscena(e) && !e.resumen) return null;
  return (
    <section className="pagina escena-hilo">
      {hayEscena(e) && (
        <ul className="escena-datos">
          {e.lugar && <li><span aria-hidden="true">📍</span> {e.lugar}</li>}
          {e.momento && <li><span aria-hidden="true">🕰️</span> {e.momento}</li>}
          {e.presentes && <li><span aria-hidden="true">👥</span> {e.presentes}</li>}
          {e.ambiente && <li><span aria-hidden="true">🌦️</span> {e.ambiente}</li>}
        </ul>
      )}
      {e.resumen && (
        <details className="escena-resumen" open={perdidos > 0}>
          <summary>
            {perdidos > 0 ? `Lo que te perdiste (${perdidos} ${perdidos === 1 ? "mensaje nuevo" : "mensajes nuevos"})` : "Hasta ahora…"}
            {e.resumen_at && <span className="tenue-inline"> · {haceCuanto(e.resumen_at)}</span>}
          </summary>
          <TextoDiscord texto={e.resumen} />
          {seguir && (
            <button type="button" className="boton chico secundario" onClick={seguir}>↓ Seguir donde lo dejaste</button>
          )}
        </details>
      )}
      {pie}
    </section>
  );
}

/** En el hilo del máster: la escena y, con un toque, cambiarla. */
export function EscenaMaster({ raiz, presentes }: { raiz: number; presentes: string[] }) {
  const qc = useQueryClient();
  const datos = useQuery({ queryKey: ["estado-hilo-master", raiz], queryFn: () => estadoHiloMaster(raiz), refetchInterval: 60_000 });
  const [form, setForm] = useState<DatosEstadoHilo | null>(null);
  const guardar = useMutation({
    mutationFn: () => ponerEstadoHilo(raiz, form!),
    onSuccess: () => { setForm(null); qc.invalidateQueries({ queryKey: ["estado-hilo-master", raiz] }); },
  });
  const d = datos.data;
  if (!d) return null;
  const e = d.estado;
  const abrir = () => setForm(e ? { lugar: e.lugar, momento: e.momento, presentes: e.presentes, ambiente: e.ambiente, resumen: e.resumen } : { ...vacia });
  // Un aviso si el hilo va largo y el resumen se ha quedado atrás.
  const largo = e?.resumen ? d.desde_resumen >= 10 : d.respuestas >= 15;
  const aviso = largo && (e?.resumen ? `Van ${d.desde_resumen} respuestas desde el resumen.` : `El hilo lleva ${d.respuestas} respuestas y no tiene resumen.`);

  if (form) {
    const poner = (k: keyof DatosEstadoHilo) => (v: string) => setForm({ ...form, [k]: v });
    const campo = (k: Exclude<keyof DatosEstadoHilo, "resumen">, etiqueta: string, max: number, pista: string) => (
      <label><span className="etiqueta">{etiqueta}</span>
        <input className="campo" maxLength={max} value={form[k]} onChange={(ev) => poner(k)(ev.target.value)} placeholder={pista} />
      </label>
    );
    return (
      <form className="pagina escena-hilo tl-form" onSubmit={(ev) => { ev.preventDefault(); guardar.mutate(); }}>
        <h2>Escena</h2>
        <div className="rejilla-campos ancha">
          {campo("lugar", "📍 Dónde", 120, "La sede, sala de mapas")}
          {campo("momento", "🕰️ Cuándo", 120, "Día 3 de Lamashan, al anochecer")}
          {campo("presentes", "👥 Quién está", 300, "Varvara, Dante y el posadero")}
          {campo("ambiente", "🌦️ Tiempo y luz", 200, "Lluvia; luz de velas")}
        </div>
        <div className="fila-botones">
          {presentes.length > 0 && (
            <button type="button" className="boton chico secundario" onClick={() => setForm({ ...form, presentes: listaY(presentes) })}>👥 Los del hilo</button>
          )}
          {d.anterior && !e && (
            <button type="button" className="boton chico secundario"
              onClick={() => setForm({ ...form, lugar: d.anterior!.lugar, momento: d.anterior!.momento, presentes: d.anterior!.presentes, ambiente: d.anterior!.ambiente })}>
              Como el último hilo del canal
            </button>
          )}
        </div>
        <CampoTexto etiqueta="Hasta ahora… (resumen para quien se lo perdió)" valor={form.resumen} cambiar={poner("resumen")} rows={4} maxLength={4000}
          placeholder="Llegasteis a la posada empapados. El posadero os habló de las luces del cementerio y Dante se ofreció a ir esta noche…" />
        {guardar.error && <p className="error">{guardar.error.message}</p>}
        <div className="fila acciones-pie">
          <span />
          <div className="fila">
            <button type="button" className="boton chico secundario" onClick={() => setForm(null)}>Cancelar</button>
            <button className="boton chico" disabled={guardar.isPending}>{guardar.isPending ? "Guardando…" : "Guardar"}</button>
          </div>
        </div>
      </form>
    );
  }

  const boton = <button type="button" className="boton chico secundario" onClick={abrir}>✎ {e && (hayEscena(e) || e.resumen) ? "Escena" : "Poner la escena"}</button>;
  if (!e || (!hayEscena(e) && !e.resumen)) {
    return (
      <div className="escena-poner fila">
        {aviso ? <span className="nota escena-aviso">{aviso}</span> : <span className="nota">Sin escena: dónde, cuándo, quién está…</span>}
        {boton}
      </div>
    );
  }
  return (
    <EscenaVista e={e} pie={
      <div className="fila acciones-pie">
        {aviso ? <span className="nota escena-aviso">{aviso}</span> : <span />}
        {boton}
      </div>
    } />
  );
}
