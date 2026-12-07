import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { fichaRevelada, imagenFichaJugador, type FichaDatos } from "../lib/api";
import { Retrato } from "../components/Retrato";
import { TextoConImagenes } from "../components/Trasfondo";
import { OrdenesPermanentes } from "../components/Ordenes";
import { CuestionarioFicha } from "./Cuestionario";
import { useCampanaDe } from "../lib/usarCampana";
import { copiasDe, ESQUEMA, esObjeto, HABILIDADES, modificador, mostrar, conSigno, ordenados, type DatosHabilidad } from "../lib/ficha";
import { nubeConfigurada } from "../lib/supabase";

/* El jugador solo recibe lo revelado (lo filtra el servidor). Aquí, lo que no
   llega se pinta como hueco: la ficha en blanco ES la premisa. */

const Olvido = () => <span className="olvido" title="No lo recuerdas">?</span>;

function Seccion({ titulo, vacia, children }: { titulo: string; vacia: boolean; children: ReactNode }) {
  return (
    <section className={`pagina ${vacia ? "olvidada" : ""}`}>
      <h2>{titulo}</h2>
      {children}
    </section>
  );
}

function Pg({ f }: { f: FichaDatos }) {
  const pg = esObjeto(f.pg) ? f.pg : {};
  const max = typeof pg.max === "number" ? pg.max : 0;
  const act = typeof pg.actual === "number" ? pg.actual : max;
  return (
    <>
      <p className="pg">
        <span className="pg-actual">{act}</span>
        <span className="pg-max">/ {max}</span>
      </p>
      <span className="barra vida">
        <span style={{ width: `${max ? Math.max(0, Math.min(100, (act / max) * 100)) : 0}%` }} />
      </span>
    </>
  );
}

type Grupo = Extract<(typeof ESQUEMA)[number], { tipo: "grupo" }>;

function Casillas({ s, f }: { s: Grupo; f: FichaDatos }) {
  const g = esObjeto(f[s.clave]) ? (f[s.clave] as Record<string, unknown>) : null;
  return (
    <div className={`casillas ${s.mod ? "atributos" : ""}`}>
      {s.campos.map((c) => {
        const v = g?.[c.clave];
        const m = s.mod ? modificador(v) : null;
        return (
          <div key={c.clave} className={`casilla ${v === undefined ? "vacia" : ""}`} title={c.etiqueta}>
            <span className="casilla-nombre">{c.corta ?? c.etiqueta}</span>
            <span className="casilla-valor">{v === undefined ? <Olvido /> : mostrar(v, c.signo)}</span>
            {s.mod && <span className="casilla-mod">{m === null ? "" : conSigno(m)}</span>}
          </div>
        );
      })}
    </div>
  );
}

const ATRIBUTOS = ESQUEMA.find((s): s is Grupo => s.tipo === "grupo" && s.clave === "atributos")!;

/* Arriba, como en la Hermandad: el retrato grande a la izquierda (con los PG
   debajo, que se ven siempre) y los atributos a la derecha. */
function Cabeza({ f, jugadorId }: { f: FichaDatos; jugadorId: string }) {
  return (
    <section className="pagina ficha-cabeza">
      <div className="ficha-cabeza-izq">
        <Retrato jugadorId={jugadorId} editable lamina />
        <div className="ficha-cabeza-pg">
          <span className="etiqueta">Puntos de golpe</span>
          <Pg f={f} />
        </div>
      </div>
      <div className="ficha-cabeza-der">
        <h2>{ATRIBUTOS.titulo}</h2>
        <Casillas s={ATRIBUTOS} f={f} />
      </div>
    </section>
  );
}

/* La descripción de un rasgo, dote o conjuro, legible: un párrafo por línea y
   las etiquetas de las reglas («Beneficio:», «Normal:», «Especial:»…) en negrita. */
const ETIQUETA = /^([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñü/() ]{1,30}):\s+/;
function Descripcion({ texto }: { texto: string }) {
  const parrafos = texto.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return (
    <div className="entrada-texto">
      {parrafos.map((l, i) => {
        const m = ETIQUETA.exec(l);
        return <p key={i}>{m ? <><b>{m[1]}:</b> {l.slice(m[0].length)}</> : l}</p>;
      })}
    </div>
  );
}

function Cuerpo({ f, jugadorId, fuera = [] }: { f: FichaDatos; jugadorId: string; fuera?: string[] }) {
  // Con ficha secreta lo que falta es olvido; sin ella, simplemente no está apuntado.
  const secreta = useCampanaDe(jugadorId).campana?.ficha_secreta !== false;
  const hueco = <p className="hueco">{secreta ? "No lo recuerdas." : "Nada apuntado."}</p>;
  return (
    <>
      {ESQUEMA.filter((s) => !("clave" in s) || !fuera.includes(s.clave)).map((s) => {
        if (s.tipo === "identidad") {
          const alguna = s.campos.some((c) => f[c.clave] !== undefined);
          return (
            <Seccion key="identidad" titulo={s.titulo} vacia={!alguna}>
              <dl className="renglones">
                {s.campos.map((c) => (
                  <div key={c.clave}>
                    <dt>{c.etiqueta}</dt>
                    <dd>{f[c.clave] === undefined ? <Olvido /> : mostrar(f[c.clave])}</dd>
                  </div>
                ))}
              </dl>
            </Seccion>
          );
        }

        if (s.tipo === "pg") {
          return (
            <Seccion key="pg" titulo={s.titulo} vacia={false}>
              <Pg f={f} />
            </Seccion>
          );
        }

        if (s.tipo === "grupo") {
          return (
            <Seccion key={s.clave} titulo={s.titulo} vacia={!esObjeto(f[s.clave])}>
              <Casillas s={s} f={f} />
            </Seccion>
          );
        }

        if (s.tipo === "habilidades") {
          /* Llegan solo las reveladas (con su total ya calculado). Si hay alguna,
             se pinta el catálogo entero y las demás quedan con "?". */
          const hab = esObjeto(f.habilidades) ? f.habilidades : {};
          const filas = HABILIDADES.flatMap((def) => [
            { k: def.clave, def },
            ...(def.abierta ? copiasDe(def.clave, hab).map((k) => ({ k, def })) : []),
          ]);
          const alguna = filas.some(({ k }) => esObjeto(hab[k]));
          return (
            <Seccion key={s.clave} titulo={s.titulo} vacia={!alguna}>
              {!alguna ? hueco : (
                <ul className="habilidades">
                  {filas.map(({ k, def }) => {
                    const h = esObjeto(hab[k]) ? (hab[k] as DatosHabilidad) : null;
                    return (
                      <li key={k} className={h ? (h.clase ? "de-clase" : "") : "vacia"}>
                        <span className="hab-nombre">
                          {def.nombre}
                          {h?.detalle && <span className="tenue-inline"> ({h.detalle})</span>}
                          {h?.clase && <span className="hab-at" title="Habilidad de clase">clase</span>}
                        </span>
                        <span className="cifra">
                          {!h ? <Olvido /> : typeof h.total === "number" ? conSigno(h.total) : <span className="tenue-inline" title="Sin entrenar">—</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Seccion>
          );
        }

        if (s.tipo === "lista") {
          const items = ordenados(f[s.clave]).map(([, it]) => it);
          return (
            <Seccion key={s.clave} titulo={s.titulo} vacia={items.length === 0}>
              {items.length === 0 ? hueco : (
                <ul className="entradas">
                  {items.map((it, i) => (
                    <li key={i}>
                      {/* Solo el nombre; la descripción, al tocarlo (si no, la ficha sería enorme). */}
                      {it.texto ? (
                        <details className="entrada">
                          <summary>
                            <span className="entrada-nombre">{it.nombre || "—"}</span>
                            {typeof it.total === "number" && <span className="cifra"> {conSigno(it.total)}</span>}
                          </summary>
                          <Descripcion texto={it.texto} />
                        </details>
                      ) : (
                        <>
                          <span className="entrada-nombre">{it.nombre || "—"}</span>
                          {typeof it.total === "number" && <span className="cifra"> {conSigno(it.total)}</span>}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Seccion>
          );
        }

        const t = f[s.clave];
        return (
          <Seccion key={s.clave} titulo={s.titulo} vacia={typeof t !== "string" || !t}>
            {/* Con formato (negrita, cursiva, títulos, listas…) y sus imágenes. */}
            {typeof t === "string" && t
              ? <TextoConImagenes texto={t} capitular cargar={(id) => imagenFichaJugador(jugadorId, id)} />
              : hueco}
          </Seccion>
        );
      })}
      <Ordenes jugadorId={jugadorId} />
      <CuestionarioFicha jugadorId={jugadorId} />
    </>
  );
}

/** Las órdenes permanentes (qué hace tu personaje si no contestas a tiempo), en las campañas por escrito. */
function Ordenes({ jugadorId }: { jugadorId: string }) {
  const escrito = !!useCampanaDe(jugadorId).campana?.asincrona;
  return escrito && nubeConfigurada ? <OrdenesPermanentes jugadorId={jugadorId} /> : null;
}

/* Antes de la ficha: el servidor no la da hasta que el máster la marca como
   asignada. (Con el cuestionario a medias ni se llega aquí: JugadorLayout
   solo enseña el cuestionario.) */
function Espera({ jugadorId }: { jugadorId: string }) {
  return (
    <section className="pagina espera">
      <Retrato jugadorId={jugadorId} editable grande />
      <p className="espera-frase">El puto Dan te está haciendo la ficha, ten paciencia.</p>
      <p className="tenue">Se abrirá sola cuando esté lista. Mientras tanto, toca el círculo para subir un retrato de tu personaje.</p>
    </section>
  );
}

export function Ficha() {
  const { jugadorId } = useParams({ from: "/j/$jugadorId" });
  // Misma consulta (y caché) que la cabecera.
  const ficha = useQuery({
    queryKey: ["ficha", jugadorId],
    queryFn: () => fichaRevelada(jugadorId),
    enabled: nubeConfigurada,
    refetchInterval: 60_000,
  });

  if (!nubeConfigurada) return <Cuerpo f={{}} jugadorId={jugadorId} />;
  if (ficha.error) return <p className="error-claro">{ficha.error.message}</p>;
  if (!ficha.isSuccess) return <p className="tenue-claro">Cargando…</p>;
  return ficha.data ? (
    <>
      <Cabeza f={ficha.data} jugadorId={jugadorId} />
      <Cuerpo f={ficha.data} jugadorId={jugadorId} fuera={["pg", "atributos"]} />
    </>
  ) : (
    <>
      <Espera jugadorId={jugadorId} />
      <CuestionarioFicha jugadorId={jugadorId} />
    </>
  );
}
