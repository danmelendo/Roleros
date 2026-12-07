import { useContext, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { adjuntarImagen, adjuntarImagenMaster, editarPublicacion, editarPublicacionMaster, listaY, type ImagenNueva, type Publicacion } from "../lib/api";
import { useVerVotacion } from "./Votacion";
import { ESTADOS_PUB, nombreResultado, nombreTipoPub } from "../lib/cronica";
import { haceCuanto, oroConSigno } from "../lib/formato";
import { cuenta, cuentaDados, signo, sugerir, yaTirada } from "../lib/tiradas";
import { sinFormato } from "../lib/discordmd";
import { CampoTexto, TextoDiscord } from "./TextoDiscord";
import { Cara } from "./Retrato";
import { AVISO_IMAGENES, ElegirImagenes, ImagenesPub, MAX_IMAGENES, SOLO_IMAGEN, VisorImagenes } from "./Imagenes";

/** La tirada hecha: «🎲 Diplomacia 15 +6 +2 = 23», con el 20 o el 1 natural marcados y la CD si se ve. */
function Dados({ p }: { p: Publicacion }) {
  // Ficha secreta: el dado sí, pero no lo que suma su personaje ni el total.
  if (p.tirada === null && p.tirada_oculta && p.dado !== null) {
    return (
      <p className={`dados ${p.modo === "d20" && p.dado === 20 ? "natural-20" : ""} ${p.modo === "d20" && p.dado === 1 ? "natural-1" : ""}`}>
        <span className="dados-que">🎲 {p.habilidad}</span>
        <span className="dados-cuenta">{p.modo === "10" ? "toma 10: " : p.modo === "20" ? "toma 20: " : ""}{p.dado} + ?{p.extra ? ` ${signo(p.extra)}` : ""} =</span>
        <b className="dados-total">?</b>
        {p.cd !== null && <span className="dados-cd">CD {p.cd}</span>}
      </p>
    );
  }
  if (p.tirada === null) return null;
  if (p.dados) {
    return (
      <p className="dados">
        <span className="dados-que">🎲 {p.habilidad}</span>
        <span className="dados-cuenta">{cuentaDados(p.dados, p.extra)} =</span>
        <b className="dados-total">{p.tirada}</b>
      </p>
    );
  }
  if (p.dado === null || p.bono === null) return null;
  return (
    <p className={`dados ${p.modo === "d20" && p.dado === 20 ? "natural-20" : ""} ${p.modo === "d20" && p.dado === 1 ? "natural-1" : ""}`}>
      <span className="dados-que">🎲 {p.habilidad}</span>
      <span className="dados-cuenta">{cuenta(p.dado, p.bono, p.extra, p.modo)} =</span>
      <b className="dados-total">{p.tirada}</b>
      {p.cd !== null && (
        <span className={`dados-cd ${sugerir(p.tirada, p.cd, p.que, p.dado, p.modo) === "exito" ? "gana" : "pierde"}`}>CD {p.cd}</span>
      )}
    </p>
  );
}

/* Con quién va (o a quién suma, en una respuesta), en negrita delante del texto:
   «**Con Ana y Bruno:** Oye…». Si el texto empieza por algo que solo vale a
   principio de línea (cita, lista, título), el texto va en la línea siguiente. */
const DE_LINEA = /^(#{1,3} |-# |>>> |> |```|\s*[-*] |\s*\d{1,9}\. )/;
const sinMarcas = (t: string) => t.replace(/([\\*_~`|[\]<>])/g, "\\$1");
function conQuienEnTexto(p: Publicacion, con: string[]): string {
  if (!con.length) return p.texto;
  const prefijo = `**${p.responde_a !== null ? "Suma a" : "Con"} ${sinMarcas(listaY(con))}:**`;
  if (p.texto === SOLO_IMAGEN) return prefijo;
  return `${prefijo}${DE_LINEA.test(p.texto) ? "\n" : " "}${p.texto}`;
}

/* Corregir el texto (erratas): el jugador, lo suyo escrito en la app; el máster, todo.
   La base de datos lo vuelve a comprobar, y cambia también el mensaje de Discord. */
function useEditar(p: Publicacion) {
  const visor = useContext(VisorImagenes); // el jugador que mira; null en el biombo
  const puede = visor ? p.jugador_id === visor && p.origen !== "discord" && p.tipo !== "peticion" : true;
  const [abierto, setAbierto] = useState(false);
  // Añadir imágenes a lo ya publicado (las del jugador esperan al máster). Una petición no lleva.
  const [imagen, setImagen] = useState(false);
  const caben = MAX_IMAGENES - (p.imagenes ?? []).filter((i) => i.estado !== "rechazada").length - (p.imagenes_en_espera ?? 0);
  const puedeImagen = puede && p.tipo !== "peticion" && caben > 0;
  return {
    puede, abierto, abrir: () => setAbierto(true), cerrar: () => setAbierto(false), visor,
    puedeImagen, caben, imagen, abrirImagen: () => setImagen(true), cerrarImagen: () => setImagen(false),
  };
}

function BotonImagen({ e }: { e: ReturnType<typeof useEditar> }) {
  if (!e.puedeImagen || e.imagen || e.abierto) return null;
  return <button type="button" className="pub-editar" title="Añadir una imagen" aria-label="Añadir una imagen" onClick={e.abrirImagen}>📷</button>;
}

function AnadirImagen({ p, e }: { p: Publicacion; e: ReturnType<typeof useEditar> }) {
  const qc = useQueryClient();
  const [imagenes, setImagenes] = useState<ImagenNueva[]>([]);
  const subir = useMutation({
    mutationFn: async () => {
      for (const im of imagenes.slice(0, e.caben)) {
        if (e.visor) await adjuntarImagen(e.visor, p.id, im);
        else await adjuntarImagenMaster(p.id, im);
      }
    },
    onSuccess: () => e.cerrarImagen(),
    onSettled: () => qc.invalidateQueries(),
  });
  return (
    <div className="pub-editor">
      <ElegirImagenes valor={imagenes} cambiar={(v) => setImagenes(v.slice(0, e.caben))} aviso={e.visor ? AVISO_IMAGENES : undefined} />
      {subir.error && <p className="error">{subir.error.message}</p>}
      <div className="fila">
        <button type="button" className="boton chico secundario" onClick={e.cerrarImagen} disabled={subir.isPending}>Cancelar</button>
        <button type="button" className="boton chico" onClick={() => subir.mutate()} disabled={!imagenes.length || subir.isPending}>
          {subir.isPending ? "Subiendo…" : e.visor ? "Enviar al máster" : "Añadir"}
        </button>
      </div>
    </div>
  );
}

function BotonEditar({ e }: { e: ReturnType<typeof useEditar> }) {
  if (!e.puede || e.abierto) return null;
  return <button type="button" className="pub-editar" title="Corregir el texto" aria-label="Editar" onClick={e.abrir}>✎</button>;
}

function Editor({ p, e }: { p: Publicacion; e: ReturnType<typeof useEditar> }) {
  const qc = useQueryClient();
  const [texto, setTexto] = useState(p.texto === SOLO_IMAGEN ? "" : p.texto);
  const conImagenes = (p.imagenes?.length ?? 0) > 0;
  const nuevo = texto.trim() || (conImagenes ? SOLO_IMAGEN : "");
  const guardar = useMutation({
    mutationFn: () => (e.visor ? editarPublicacion(e.visor, p.id, nuevo) : editarPublicacionMaster(p.id, nuevo)),
    onSuccess: () => { qc.invalidateQueries(); e.cerrar(); },
  });
  return (
    <div className="pub-editor">
      <CampoTexto valor={texto} cambiar={setTexto} rows={4} />
      {guardar.error && <p className="error">{guardar.error.message}</p>}
      <div className="fila">
        <button type="button" className="boton chico secundario" onClick={e.cerrar} disabled={guardar.isPending}>Cancelar</button>
        <button type="button" className="boton chico" onClick={() => guardar.mutate()} disabled={!nuevo || nuevo === p.texto || guardar.isPending}>
          {guardar.isPending ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </div>
  );
}

/** Una publicación de la crónica. La usan el jugador y el máster (con `pie` distinto).
    `enHilo`: dentro de la pantalla del hilo (no hace falta decir a qué contesta). */
export function TarjetaPublicacion({ p, pie, enHilo }: { p: Publicacion; pie?: ReactNode; enHilo?: boolean }) {
  const edicion = useEditar(p);
  // Si lleva votación: su introducción (el texto con las opciones es el de Discord) y la votación debajo.
  const vot = useVerVotacion(p.id);
  // Con quién va: personajes y PNJ (lo viejo solo tenía destinatario).
  const con = p.con_quien?.length ? p.con_quien.map((x) => x.nombre) : p.destinatario_nombre ? [p.destinatario_nombre] : [];
  // «Espera al máster» no se le dice al jugador en una conversación (con otros) en la que el
  // máster aún no ha intervenido: el máster la tiene en su cola y decide si entra.
  const conversacion = con.length > 0 || (p.participantes?.length ?? 0) > 1;
  const conSello = p.estado !== "libre" && p.estado !== "vista" && !(p.estado === "pendiente" && p.master_dentro === false && conversacion);
  // Lo que dice un PNJ con ficha (lo escribe el máster, con el jugador_id del PNJ) va como lo de un personaje.
  const comoPnj = p.origen === "master" && !!p.jugador_id && p.tipo !== "peticion";
  const delMaster = !comoPnj && (p.tipo === "narracion" || p.tipo === "peticion" || p.origen === "master");
  const respuesta = !enHilo && p.responde_a !== null && p.responde_a_autor && (
    <p className="pub-responde">
      en respuesta a <b>{p.responde_a_autor}</b>{p.responde_a_texto && p.responde_a_texto !== SOLO_IMAGEN && <>: «{sinFormato(p.responde_a_texto)}{p.responde_a_texto.length >= 140 ? "…" : ""}»</>}
    </p>
  );

  // La petición de tirada: qué tiene que tirar quién; luego, lo que salió.
  if (p.tipo === "peticion") {
    return (
      <article className={`pagina pub pub-peticion pub-master ${!yaTirada(p) ? "por-tirar" : ""}`}>
        <div className="pub-cabeza">
          <span className="pub-autor">{p.autor}</span>
          <span className="etiqueta pub-meta">
            Tirada pedida · {haceCuanto(p.created_at)}
            {p.privado && <> · en privado</>}
            {p.editada_at && <> · editado</>}
          </span>
          {!yaTirada(p) && <span className="sello espera">Por tirar</span>}
          <BotonEditar e={edicion} />
        </div>
        {respuesta}
        <p className="peticion-que">
          <b>{p.para_nombre ?? "¿?"}</b>, tira <b>{p.habilidad}</b>
          {p.modo !== "d20" && <> (tomando {p.modo})</>}
          {p.extra ? <> con {signo(p.extra)}</> : null}
          {p.cd !== null && <> · CD {p.cd}</>}
        </p>
        {edicion.abierto ? <Editor p={p} e={edicion} /> : p.texto && p.texto !== "Tira." && <TextoDiscord className="pub-texto" texto={p.texto} />}
        <Dados p={p} />
        {p.tirada_por === "master" && <p className="nota">Tirada por el máster: se pasó el plazo.</p>}
        {pie}
      </article>
    );
  }

  // Solo imágenes y ninguna a la vista (las rechazó el máster): no queda nada que enseñar.
  const vacia = p.texto === SOLO_IMAGEN && !p.imagenes?.length && !p.imagenes_en_espera
    && !yaTirada(p) && !p.resultado && !p.respuesta_dm && !p.efectos?.length;
  if (vacia) return null;

  return (
    <article className={`pagina pub pub-${p.tipo} ${delMaster ? "pub-master" : ""}`} style={{ borderLeftColor: p.color ?? undefined }}>
      {/* Lo que dice un personaje lleva su retrato al lado (si tiene). */}
      {!delMaster && p.jugador_id && <Cara jugadorId={p.jugador_id} nombre={p.autor} />}
      <div className="pub-cabeza">
        <span className="pub-autor" style={{ color: p.color ?? undefined }}>{p.autor}</span>
        <span className="etiqueta pub-meta">
          {/* Con quién va no se pone aquí, sino en negrita al principio del texto. La charla es lo normal: sin etiqueta. */}
          {p.tipo !== "charla" && <>{nombreTipoPub(p.tipo)} · </>}
          {haceCuanto(p.created_at)}
          {p.origen === "discord" && <> · Discord</>}
          {p.privado && (con.length || p.destinatario || p.responde_a ? <> · privado</> : <> · solo el máster</>)}
          {p.editada_at && <> · editado</>}
        </span>
        {conSello && <span className={`sello ${p.estado}`}>{ESTADOS_PUB[p.estado]}</span>}
        <BotonImagen e={edicion} />
        {!vot && <BotonEditar e={edicion} />}
      </div>
      {respuesta}
      <Dados p={p} />
      {/* «Continuar» del máster: una respuesta con resultado (y quizá efectos). */}
      {p.tipo === "narracion" && p.resultado && <p className="pub-resultado">{nombreResultado(p.resultado)}</p>}
      {edicion.abierto ? <Editor p={p} e={edicion} />
        : vot ? vot.intro && <TextoDiscord className="pub-texto" texto={vot.intro} />
        : (p.texto !== SOLO_IMAGEN || con.length > 0) && <TextoDiscord className="pub-texto" texto={conQuienEnTexto(p, con)} />}
      {vot?.nodo}
      <ImagenesPub p={p} />
      {edicion.imagen && <AnadirImagen p={p} e={edicion} />}
      {(p.respuesta_dm || (p.resultado && p.tipo !== "narracion")) && (
        <blockquote className="respuesta-dm">
          <span className="etiqueta">El máster{p.resultado && ` · ${nombreResultado(p.resultado)}`}</span>
          {p.respuesta_dm && <TextoDiscord texto={p.respuesta_dm} />}
        </blockquote>
      )}
      {p.efectos.length > 0 && (
        <ul className="efectos-lista">
          {p.efectos.map((e) => (
            <li key={e.jugador}>
              <b>{e.nombre}</b>
              {e.oro ? <span className={e.oro > 0 ? "gana" : "pierde"}> {oroConSigno(e.oro)}</span> : null}
              {e.recibe.length > 0 && (
                <span className="gana">
                  {" "}+ {e.recibe.map((r) => `${r.item}${r.cantidad > 1 ? ` ×${r.cantidad}` : ""}${r.de ? ` (de ${r.de})` : ""}`).join(", ")}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {pie}
    </article>
  );
}
