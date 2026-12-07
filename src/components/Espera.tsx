import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { esperaHiloMaster, listaY, ordenesDe, tirarPorJugador, type Espera, type EsperaPj } from "../lib/api";
import { haceCuanto } from "../lib/formato";
import { TextoDiscord } from "./TextoDiscord";

/* A quién espera un hilo y cuánto le queda de plazo. El plazo no hace nada
   solo: al vencer, el máster puede seguir sin ese PJ (con sus órdenes
   permanentes, o tirando por él). Decide el máster. */

const horasDesde = (iso: string) => (Date.now() - Date.parse(iso)) / 3_600_000;
export const vencido = (desde: string, plazo: number) => horasDesde(desde) >= plazo;
/** «22 horas», «3 días». */
export function duracion(horas: number): string {
  const h = Math.max(1, Math.round(horas));
  if (h < 48) return `${h} ${h === 1 ? "hora" : "horas"}`;
  return `${Math.round(h / 24)} días`;
}
export const quedan = (desde: string, plazo: number) => duracion(plazo - horasDesde(desde));

/** En el hilo del jugador: si le esperan a él (y cuánto le queda) y a quién más se espera. */
export function EsperaJugador({ espera, jugadorId }: { espera?: Espera | null; jugadorId: string }) {
  if (!espera?.pj.length) return null;
  const yo = espera.pj.find((x) => x.id === jugadorId);
  const otros = espera.pj.filter((x) => x.id !== jugadorId);
  const pasado = yo && vencido(yo.desde, espera.plazo_horas);
  return (
    <div className="espera-hilo">
      {yo && (
        <p className={`espera-yo ${pasado ? "vencido" : ""}`}>
          ⏳ {yo.por === "tirada" ? "Tu tirada espera" : "Te esperan"} desde {haceCuanto(yo.desde)}.{" "}
          {pasado
            ? "Se ha pasado el plazo: el máster puede seguir sin ti, con tus órdenes permanentes."
            : `Te quedan unas ${quedan(yo.desde, espera.plazo_horas)}.`}
        </p>
      )}
      {otros.length > 0 && (
        <p className="tenue-claro espera-otros">
          Esperando a {listaY(otros.map((o) => (o.por === "tirada" ? `${o.nombre} (su tirada)` : o.nombre)))}.
        </p>
      )}
    </div>
  );
}

function FilaEspera({ x, plazo, ordenes, alTirar }: { x: EsperaPj; plazo: number; ordenes?: string; alTirar: () => void }) {
  const qc = useQueryClient();
  const pasado = vencido(x.desde, plazo);
  const tirar = useMutation({
    mutationFn: () => tirarPorJugador(x.peticion!),
    onSuccess: () => { alTirar(); qc.invalidateQueries({ queryKey: ["espera-hilo"] }); },
  });
  return (
    <div className={`espera-fila ${pasado ? "vencido" : ""}`}>
      <div className="fila">
        <span>
          <b>{x.nombre}</b> · {x.por === "tirada" ? "su tirada" : "que conteste"} · {haceCuanto(x.desde)}
        </span>
        {pasado ? <span className="sello vencido">⌛ Plazo vencido</span> : <span className="tenue-inline">quedan {quedan(x.desde, plazo)}</span>}
      </div>
      {ordenes ? (
        <details className="espera-ordenes">
          <summary>Sus órdenes permanentes</summary>
          <TextoDiscord texto={ordenes} />
        </details>
      ) : (
        pasado && <p className="nota">No ha dejado órdenes permanentes.</p>
      )}
      {pasado && x.por === "tirada" && x.peticion && (
        <button type="button" className="boton chico secundario" disabled={tirar.isPending}
          onClick={() => confirm(`¿Tirar por ${x.nombre}? Se tira con su ficha y queda apuntado que lo tiraste tú.`) && tirar.mutate()}>
          {tirar.isPending ? "Tirando…" : `🎲 Tirar por ${x.nombre}`}
        </button>
      )}
      {tirar.error && <p className="error">{tirar.error.message}</p>}
    </div>
  );
}

/** En el hilo del biombo: a quién se espera, el plazo, sus órdenes y tirar por él si no llega. */
export function EsperaMaster({ raiz, alCambiar }: { raiz: number; alCambiar: () => void }) {
  const espera = useQuery({ queryKey: ["espera-hilo", raiz], queryFn: () => esperaHiloMaster(raiz), refetchInterval: 30_000 });
  const ids = (espera.data?.pj ?? []).map((x) => x.id);
  const ordenes = useQuery({ queryKey: ["ordenes", ids.join(",")], queryFn: () => ordenesDe(ids), enabled: ids.length > 0 });
  const e = espera.data;
  if (!e || (!e.master && !e.pj.length)) return null;
  return (
    <section className="pagina espera-master">
      <h3>⏳ Esperando</h3>
      {e.master && <p className="espera-fila">A ti, desde {haceCuanto(e.master.desde)}.</p>}
      {e.pj.map((x) => (
        <FilaEspera key={`${x.id}-${x.por}`} x={x} plazo={e.plazo_horas} alTirar={alCambiar}
          ordenes={ordenes.data?.find((o) => o.jugador_id === x.id)?.texto || undefined} />
      ))}
    </section>
  );
}
