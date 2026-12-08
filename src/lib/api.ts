import { supabase } from "./supabase";
import { campanaMaster } from "./campana";

/** asincrona: se juega también por escrito (crónica, tiempo libre, votaciones…).
    ficha_secreta: el jugador solo conoce de su ficha lo que el máster le revela. */
export type Campana = { id: string; nombre: string; lema: string | null; orden: number; activa: boolean; asincrona: boolean; ficha_secreta: boolean };
/** nombre: el del jugador (la persona); personaje: el que sale en la crónica
    (con la ficha secreta, el del jugador hasta que se le revela el suyo). */
/** Una ficha (un personaje). nombre: el del jugador (la persona). persona: las fichas de una campaña con la
    misma persona son de la misma persona; solo una está activa, la principal (la que ve y juega). */
export type Jugador = { id: string; nombre: string; color: string | null; orden: number; activo: boolean; oro: number; campana_id: string; persona: string; personaje?: string; pnj?: boolean };
/** Las fichas de la persona de j, en su campaña (la principal primero). */
export const fichasDe = (j: Jugador, todos: Jugador[]) =>
  todos.filter((o) => o.campana_id === j.campana_id && o.persona === j.persona).sort((a, b) => Number(b.activo) - Number(a.activo));
/** Guardada: no es la principal, pero su persona sigue de alta (tiene otra activa). */
export const guardada = (j: Jugador, todos: Jugador[]) => !j.activo && fichasDe(j, todos).some((o) => o.activo);
/** De baja: ninguna ficha de su persona está activa. */
export const deBaja = (j: Jugador, todos: Jugador[]) => !fichasDe(j, todos).some((o) => o.activo);
/** Nombre con el que sale en la crónica: el del personaje si lo tiene. */
export const nombrePj = (j: Pick<Jugador, "nombre" | "personaje">) => j.personaje || j.nombre;
/** Para el máster, en las listas: «Personaje · jugador» (si se llaman distinto). */
export const pjYJugador = (j: Pick<Jugador, "nombre" | "personaje">) => (j.personaje && j.personaje !== j.nombre ? `${j.personaje} · ${j.nombre}` : j.nombre);
/** «A», «A y B», «A, B y C». */
export const listaY = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
/** PNJ de un canal (el tendero, el posadero…). El jugador solo recibe los visibles.
    jugador_id: su ficha de PNJ (jugadores.pnj). */
export type Pnj = { id: number; canal_id: number; nombre: string; descripcion: string | null; visible?: boolean; orden?: number; jugador_id?: string | null };
/** Con quién va una publicación: personajes (id) y PNJ (pnj, sin id). */
export type ConQuien = { id: string | null; nombre: string; pnj?: boolean };

export type TipoAccion = "compra" | "entrenar" | "investigar" | "carta_pnj" | "otro";
export type EstadoAccion = "pendiente" | "resuelta" | "rechazada";
/** ingles: el nombre inglés del Manual básico (si sale del catálogo). */
export type ObjetoDado = { item: string; cantidad: number; notas?: string; ingles?: string };
export type Accion = {
  id: number;
  tipo: TipoAccion;
  texto: string;
  estado: EstadoAccion;
  respuesta_dm: string | null;
  oro_delta: number | null;
  objetos: ObjetoDado[];
  created_at: string;
  resuelta_at: string | null;
};
export type AccionMaster = Accion & { jugador_id: string };
export type ItemPetate = { id: number; item: string; cantidad: number; notas: string | null };
export type Petate = { oro: number; items: ItemPetate[] };
export type ItemInventario = ItemPetate & { jugador_id: string; visible: boolean };
export type Pregunta = { id: number; orden: number; texto: string; opciones: string[]; libre: boolean };
export type Respuesta = { pregunta_id: number; respuesta: string };
export type RespuestaMaster = Respuesta & { jugador_id: string; updated_at: string };
export type FichaDatos = Record<string, unknown>;

function ok<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/* ----------------------------------------------------------- jugador ---- */

/** La Hermandad del Alba comparte la base de datos, pero se lleva desde su propia app:
    aquí no sale en ningún sitio (ni en el biombo, donde el máster ve también las cerradas). */
const AJENA = "hermandad-del-alba";

export async function listarCampanas(): Promise<Campana[]> {
  return ok(await supabase.from("campanas").select("*").neq("id", AJENA).order("orden"));
}

export async function listarJugadores(): Promise<Jugador[]> {
  return ok(await supabase.from("jugadores").select("*").order("orden"));
}

/** Los jugadores de una campaña con el nombre de su personaje (el de la crónica). */
export async function jugadoresDe(campana: string): Promise<Jugador[]> {
  const [js, pjs] = await Promise.all([
    supabase.from("jugadores").select("*").eq("campana_id", campana).order("orden"),
    supabase.rpc("get_personajes", { p_campana: campana }),
  ]);
  const nombres = new Map(((pjs.data ?? []) as { id: string; personaje: string }[]).map((x) => [x.id, x.personaje]));
  return (ok(js) as Jugador[]).map((j) => ({ ...j, personaje: nombres.get(j.id) ?? j.nombre }));
}

/** Los PNJ visibles de los canales de una campaña (para dirigirse a ellos). */
export async function listarPnjs(campana: string): Promise<Pnj[]> {
  return ok(await supabase.rpc("get_pnjs", { p_campana: campana })) ?? [];
}

/** Todos los PNJ de un canal, para el máster. */
export async function pnjsMaster(canal: number): Promise<Pnj[]> {
  return ok(await supabase.from("pnjs").select("*").eq("canal_id", canal).order("orden").order("id"));
}

export async function guardarPnj(p: { id?: number; canal_id: number; nombre: string; descripcion: string | null; visible: boolean; orden?: number; jugador_id?: string | null }): Promise<void> {
  if (p.id) ok(await supabase.from("pnjs").update({ nombre: p.nombre, descripcion: p.descripcion, visible: p.visible }).eq("id", p.id));
  else ok(await supabase.from("pnjs").insert({ canal_id: p.canal_id, nombre: p.nombre, descripcion: p.descripcion, visible: p.visible, orden: p.orden ?? 0, jugador_id: p.jugador_id ?? null }));
}

export async function borrarPnj(id: number): Promise<void> {
  ok(await supabase.from("pnjs").delete().eq("id", id));
}

/** Las preguntas activas de UNA campaña (cada jugador responde las de la suya). */
export async function listarPreguntas(campanaId: string): Promise<Pregunta[]> {
  return ok(await supabase.from("cuestionario_preg").select("id, orden, texto, opciones, libre").eq("activa", true).eq("campana_id", campanaId).order("orden"));
}

export async function misRespuestas(jugadorId: string): Promise<Respuesta[]> {
  return ok(await supabase.rpc("get_mis_respuestas", { p_jugador: jugadorId }));
}

export async function enviarRespuesta(jugadorId: string, preguntaId: number, respuesta: string): Promise<void> {
  ok(await supabase.rpc("enviar_respuesta", { p_jugador: jugadorId, p_pregunta: preguntaId, p_respuesta: respuesta }));
}

/** Solo lo revelado: el filtrado lo hace el servidor, nunca el cliente.
 *  null = todavía no hay ficha que ver (cuestionario a medias o sin asignar). */
export async function fichaRevelada(jugadorId: string): Promise<FichaDatos | null> {
  return ok(await supabase.rpc("get_ficha_revelada", { p_jugador: jugadorId })) ?? null;
}

export async function retrato(jugadorId: string): Promise<string | null> {
  return ok(await supabase.rpc("get_retrato", { p_jugador: jugadorId })) ?? null;
}

export async function ponerRetrato(jugadorId: string, imagen: string | null): Promise<void> {
  ok(await supabase.rpc("poner_retrato", { p_jugador: jugadorId, p_imagen: imagen ?? "" }));
}

export type EntradaDiario = { id: number; texto: string; created_at: string; updated_at: string };

export async function miDiario(jugadorId: string): Promise<EntradaDiario[]> {
  return ok(await supabase.rpc("get_mi_diario", { p_jugador: jugadorId }));
}

export async function escribirDiario(jugadorId: string, id: number | null, texto: string): Promise<void> {
  ok(await supabase.rpc("escribir_diario", { p_jugador: jugadorId, p_id: id, p_texto: texto }));
}

export async function borrarDiario(jugadorId: string, id: number): Promise<void> {
  ok(await supabase.rpc("borrar_diario", { p_jugador: jugadorId, p_id: id }));
}

export async function misAcciones(jugadorId: string): Promise<Accion[]> {
  return ok(await supabase.rpc("get_mis_acciones", { p_jugador: jugadorId }));
}

export async function crearAccion(jugadorId: string, tipo: TipoAccion, texto: string): Promise<void> {
  ok(await supabase.rpc("crear_accion", { p_jugador: jugadorId, p_tipo: tipo, p_texto: texto }));
}

export async function retirarAccion(jugadorId: string, id: number): Promise<void> {
  ok(await supabase.rpc("retirar_accion", { p_jugador: jugadorId, p_id: id }));
}

export async function miPetate(jugadorId: string): Promise<Petate> {
  return ok(await supabase.rpc("get_mi_petate", { p_jugador: jugadorId })) ?? { oro: 0, items: [] };
}

/* ------------------------------------------------------------ máster ---- */

export async function accionesPendientes(): Promise<AccionMaster[]> {
  return ok(await supabase.from("acciones_offrol").select("*").eq("estado", "pendiente").order("created_at"));
}

/** Las 30 últimas respondidas; con `jugadores`, solo las de esos (los de una campaña). */
export async function accionesRespondidas(jugadores?: string[]): Promise<AccionMaster[]> {
  let q = supabase.from("acciones_offrol").select("*").neq("estado", "pendiente");
  if (jugadores) q = q.in("jugador_id", jugadores);
  return ok(await q.order("resuelta_at", { ascending: false }).limit(30));
}

/** Borra acciones ya respondidas (nunca las pendientes). Con fecha, solo las respondidas antes de ella;
    con `jugadores`, solo las de esos (los de una campaña).
    No deshace nada: el oro y los objetos que se dieron al resolverlas se quedan. Devuelve cuántas borró. */
export async function borrarRespondidas(antesDe?: Date, jugadores?: string[]): Promise<number> {
  let q = supabase.from("acciones_offrol").delete({ count: "exact" }).neq("estado", "pendiente");
  if (jugadores) q = q.in("jugador_id", jugadores);
  if (antesDe) q = q.lt("resuelta_at", antesDe.toISOString());
  const { error, count } = await q;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function borrarAccion(id: number): Promise<void> {
  ok(await supabase.from("acciones_offrol").delete().eq("id", id).neq("estado", "pendiente"));
}

export async function resolverAccion(
  id: number, estado: "resuelta" | "rechazada", respuesta: string, oro: number, objetos: ObjetoDado[],
): Promise<void> {
  ok(await supabase.rpc("resolver_accion", { p_id: id, p_estado: estado, p_respuesta: respuesta, p_oro: oro, p_objetos: objetos }));
}

export async function inventarioDe(jugadorId: string): Promise<ItemInventario[]> {
  return ok(await supabase.from("inventario").select("*").eq("jugador_id", jugadorId).order("item"));
}

export async function anadirItem(jugadorId: string, item: string, cantidad: number, notas: string | null = null, visible = true): Promise<void> {
  ok(await supabase.from("inventario").insert({ jugador_id: jugadorId, item, cantidad, notas, visible }));
}

export async function cambiarItem(id: number, cambios: Partial<Pick<ItemInventario, "item" | "cantidad" | "notas" | "visible">>): Promise<void> {
  ok(await supabase.from("inventario").update(cambios).eq("id", id));
}

export async function quitarItem(id: number): Promise<void> {
  ok(await supabase.from("inventario").delete().eq("id", id));
}

export async function ponerOro(jugadorId: string, oro: number): Promise<void> {
  ok(await supabase.from("jugadores").update({ oro }).eq("id", jugadorId));
}

/** El id es un slug del nombre ("María José" → "maria-jose"), único entre TODAS las campañas.
    `existentes` tiene que traer los jugadores de todas, no solo los de esta. */
export async function crearJugador(nombre: string, color: string, campanaId: string, existentes: Jugador[]): Promise<Jugador> {
  const base = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "jugador";
  const ids = new Set(existentes.map((j) => j.id));
  let id = base;
  for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
  const orden = Math.max(0, ...existentes.filter((j) => j.campana_id === campanaId).map((j) => j.orden)) + 1;
  return ok(await supabase.from("jugadores").insert({ id, nombre: nombre.trim(), color, orden, campana_id: campanaId }).select().single());
}

/** Nombre, color o baja (activo = false). El id no se toca nunca.
    Nombre y color son de la persona: el servidor los copia a sus otras fichas. */
/** pnj: una ficha de PNJ (no sale en la portada ni entre los PJ; el máster habla como él en la crónica). */
export async function cambiarJugador(id: string, cambios: Partial<Pick<Jugador, "nombre" | "color" | "activo" | "pnj">>): Promise<void> {
  ok(await supabase.from("jugadores").update(cambios).eq("id", id));
}

/** Otra ficha para la persona de esta: guardada y con sus respuestas del cuestionario. Devuelve su id
    (el nombre de la persona con un número, nunca el del personaje). La función es de la Hermandad. */
export async function crearFicha(de: string): Promise<string> {
  return ok(await supabase.rpc("crear_ficha", { p_de: de }));
}

/** Esta ficha pasa a ser la principal de su persona (y asignada); la anterior se guarda.
    Los avisos push de sus móviles pasan a esta. */
export async function hacerPrincipal(jugadorId: string): Promise<void> {
  ok(await supabase.rpc("hacer_principal", { p_jugador: jugadorId }));
}

/** Para el móvil del jugador: la ficha principal de la persona de esta (por si el máster la ha cambiado). null: de baja. */
export async function fichaPrincipal(jugadorId: string): Promise<string | null> {
  return ok(await supabase.rpc("ficha_principal", { p_jugador: jugadorId })) ?? null;
}

export async function esMaster(): Promise<boolean> {
  return ok(await supabase.rpc("es_master")) === true;
}

export async function fichaCompleta(jugadorId: string): Promise<{ datos: FichaDatos; asignada: boolean } | null> {
  return ok(await supabase.from("fichas").select("datos, asignada").eq("jugador_id", jugadorId).maybeSingle());
}

/** El tick de "asignada": desde ese momento el jugador ve su ficha. */
export async function asignarFicha(jugadorId: string, si: boolean): Promise<void> {
  ok(await supabase.from("fichas").update({ asignada: si }).eq("jugador_id", jugadorId));
}

export async function guardarFicha(jugadorId: string, datos: FichaDatos): Promise<void> {
  ok(await supabase.from("fichas").upsert({ jugador_id: jugadorId, datos, updated_at: new Date().toISOString() }));
}

export async function rutasReveladas(jugadorId: string): Promise<string[]> {
  const filas = ok(await supabase.from("ficha_revelado").select("campo_path").eq("jugador_id", jugadorId));
  return (filas as { campo_path: string }[]).map((f) => f.campo_path);
}

export async function revelar(jugadorId: string, ruta: string, si: boolean): Promise<void> {
  if (si) ok(await supabase.from("ficha_revelado").upsert({ jugador_id: jugadorId, campo_path: ruta }));
  else ok(await supabase.from("ficha_revelado").delete().eq("jugador_id", jugadorId).eq("campo_path", ruta));
}

export type ResumenJugador = { nombre?: string; clase?: string; nivel?: number; asignada?: boolean; respuestas: number; pendientes: number };

/** Portada del biombo: de cada jugador, su personaje, el cuestionario y sus acciones pendientes. */
export async function resumenMaster(): Promise<Record<string, ResumenJugador>> {
  const [fichas, resp, pend] = await Promise.all([
    supabase.from("fichas").select("jugador_id, datos, asignada"),
    supabase.from("cuestionario_resp").select("jugador_id"),
    supabase.from("acciones_offrol").select("jugador_id").eq("estado", "pendiente"),
  ]);
  const out: Record<string, ResumenJugador> = {};
  const de = (id: string) => (out[id] ??= { respuestas: 0, pendientes: 0 });
  for (const x of ok(pend) as { jugador_id: string }[]) de(x.jugador_id).pendientes++;
  for (const f of ok(fichas) as { jugador_id: string; datos: FichaDatos; asignada: boolean }[]) {
    const r = de(f.jugador_id);
    r.asignada = f.asignada;
    if (typeof f.datos.nombre === "string" && f.datos.nombre) r.nombre = f.datos.nombre;
    if (typeof f.datos.clase === "string" && f.datos.clase) r.clase = f.datos.clase;
    if (typeof f.datos.nivel === "number") r.nivel = f.datos.nivel;
  }
  for (const x of ok(resp) as { jugador_id: string }[]) de(x.jugador_id).respuestas++;
  return out;
}

/* ------------------------------------------------------ mesa de combate -- */

/** Lo que la mesa de combate necesita de cada PJ, sacado de su ficha. */
export type PJCombate = {
  jugadorId: string;
  jugador: string;
  color: string | null;
  nombre: string;          // el del personaje; si no hay, el del jugador
  tieneFicha: boolean;
  pgMax: number | null;
  pg: number | null;
  ca: number | null;
  toque: number | null;
  desprevenido: number | null;
  ini: number | null;
  con: number | null;
  fort: number | null;
  ref: number | null;
  vol: number | null;
  dmc: number | null;
  percepcion: number | null;
};

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const sub = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Jugadores activos (de una campaña, si se pasa) con los números de su ficha (PG, CA, iniciativa, salvaciones…). */
export async function pjsParaCombate(campanaId?: string | null): Promise<PJCombate[]> {
  const [jugadores, fichas] = await Promise.all([
    listarJugadores(),
    supabase.from("fichas").select("jugador_id, datos"),
  ]);
  const porId = new Map((ok(fichas) as { jugador_id: string; datos: FichaDatos }[]).map((f) => [f.jugador_id, f.datos]));
  return jugadores.filter((j) => j.activo && !j.pnj && (!campanaId || j.campana_id === campanaId)).map((j) => {
    const f = porId.get(j.id);
    const d = sub(f), pg = sub(d.pg), at = sub(d.atributos), co = sub(d.combate), sa = sub(d.salvaciones);
    const perc = sub(sub(d.habilidades).percepcion);
    return {
      jugadorId: j.id,
      jugador: j.nombre,
      color: j.color,
      nombre: typeof d.nombre === "string" && d.nombre.trim() ? d.nombre.trim() : j.nombre,
      tieneFicha: !!f,
      pgMax: n(pg.max), pg: n(pg.actual),
      ca: n(co.ca), toque: n(co.toque), desprevenido: n(co.desprevenido), ini: n(co.ini), dmc: n(co.dmc),
      con: n(at.con),
      fort: n(sa.fort), ref: n(sa.ref), vol: n(sa.vol),
      percepcion: n(perc.total),
    };
  });
}

/** Bestiario de la campaña (solo el máster): bloques de estadísticas para la mesa de combate. */
export type Bestia = { id: string; grupo: string; nombre: string; vd: string | null; cuantos: number; bando: "enemigo" | "aliado" | "companero"; bloque: string };

export async function listarBestiario(): Promise<Bestia[]> {
  return ok(await supabase.from("bestiario").select("id, grupo, nombre, vd, cuantos, bando, bloque").order("orden"));
}

/** Solo cambia pg.actual de la ficha (función poner_pg; el resto del JSON no se toca). */
export async function apuntarPG(jugadorId: string, actual: number): Promise<void> {
  ok(await supabase.rpc("poner_pg", { p_jugador: jugadorId, p_actual: actual }));
}

export async function respuestasDe(jugadorId: string): Promise<RespuestaMaster[]> {
  return ok(await supabase.from("cuestionario_resp").select("jugador_id, pregunta_id, respuesta, updated_at").eq("jugador_id", jugadorId));
}

/* ------------------------------------------- mesa asíncrona: crónica ---- */

export type Canal = { id: number; campana_id: string; nombre: string; descripcion: string | null; orden: number; activo: boolean; tablon: boolean; escena: string | null; musica: string | null; fondo_v?: string | null };
export type Efecto = { jugador: string; nombre: string; oro: number | null; recibe: { item: string; cantidad: number; de?: string }[] };
export type Publicacion = {
  id: number;
  editada_at?: string | null;      // se corrigió el texto (erratas)
  canal_id: number;
  jugador_id: string | null;
  autor: string;
  color: string | null;
  tipo: string;
  texto: string;
  destinatario: string | null;
  destinatario_nombre: string | null;
  para: string | null;             // a quién va (la petición de tirada; la respuesta del máster)
  para_nombre: string | null;
  responde_a: number | null;       // la publicación a la que contesta
  responde_a_autor: string | null;
  responde_a_texto: string | null;
  habilidad: string | null;   // nombre de lo que se tiró ("Sigilo")
  tirada: number | null;      // total
  tirada_oculta?: boolean;    // con la ficha secreta: ya tirada, pero el jugador no ve el número
  que: string | null;         // 'hab:sigilo', 'salv:fort'…
  modo: "d20" | "10" | "20";
  dado: number | null;
  bono: number | null;
  extra: number;
  dados: number[] | null;     // cada dado de una fórmula (2d6 → [4, 1]); el d20 va en `dado`
  cd: number | null;               // en una petición, oculta (null) hasta que se cierra, salvo cd_visible
  cd_visible: boolean;
  privado: boolean;
  /** pendiente: le toca al máster · espera: le toca tirar al jugador · vista: cerrada sin más. */
  estado: "libre" | "pendiente" | "espera" | "resuelta" | "rechazada" | "vista";
  resultado: string | null;
  respuesta_dm: string | null;
  efectos: Efecto[];
  origen: "web" | "discord" | "master";
  created_at: string;
  resuelta_at: string | null;
  implicados?: string[];
  master_dentro?: boolean | null; // en la raíz (jugador): ¿ha intervenido ya el máster?
  con?: string[];               // en bruto (máster): ids de los personajes con los que va
  con_pnj?: string[];           // en bruto (máster): nombres de los PNJ
  con_quien?: ConQuien[];       // ya resuelto: personajes y PNJ con los que va
  imagenes?: ImagenPub[];       // las que ve quien mira (el jugador: aprobadas y las suyas; el máster: todas)
  imagenes_en_espera?: number;  // (jugador) las de otros que aún esperan al máster
  // Resumen del hilo (solo en las raíces que da el canal).
  respuestas?: number;
  ultima_at?: string | null;
  participantes?: { id: string; nombre: string }[];
  me_toca?: boolean;
  espera?: Espera | null;       // en la raíz de get_hilo: a quién espera el hilo
  tirada_por?: "master" | null; // la tiró el máster por el PJ (plazo vencido)
};
/** Un hilo: la publicación que lo abre y lo que cuelga de ella, en orden. */
export type Hilo = { raiz: Publicacion; respuestas: Publicacion[] };
/** Hilo abierto en el que participa el jugador (para «te toca» y «tus hilos»). */
/** novedad_at: lo último que ha escrito otro (jugador o máster) en el hilo. */
/** te_esperan_desde: el hilo espera a este jugador (que conteste) desde entonces. */
export type MiHilo = {
  id: number; canal_id: number; autor: string; texto: string; estado: Publicacion["estado"]; me_toca: boolean; ultima_at: string; novedad_at: string | null;
  master_dentro?: boolean; varios?: boolean; te_esperan_desde?: string | null;
  // para pintarlo como fila
  tipo?: string; privado?: boolean; created_at?: string; color?: string | null; respuestas?: number; participantes?: { id: string; nombre: string }[];
};
/** El jugador solo dice lo que quiere hacer: qué se tira y si interviene el máster lo decide el máster. */
export type NuevaPublicacion = {
  canal: number;
  tipo: string;
  texto: string;
  con?: string[];      // personajes (ids de jugador)
  pnjs?: number[];     // PNJ visibles del canal
  privado?: boolean;
};

export async function listarCanales(campanaId: string): Promise<Canal[]> {
  return ok(await supabase.from("canales").select("*").eq("campana_id", campanaId).order("orden").order("id"));
}

/** Los hilos de un canal: abiertos o, con `archivados`, los ya cerrados. */
export async function cronica(jugadorId: string, canal: number, antes?: number, archivados = false): Promise<Publicacion[]> {
  return ok(await supabase.rpc("get_cronica", { p_jugador: jugadorId, p_canal: canal, p_antes: antes ?? null, p_archivados: archivados })) ?? [];
}

export async function publicar(jugadorId: string, p: NuevaPublicacion): Promise<number> {
  return ok(await supabase.rpc("publicar", {
    p_jugador: jugadorId, p_canal: p.canal, p_tipo: p.tipo, p_texto: p.texto,
    p_con: p.con ?? [], p_pnjs: p.pnjs ?? [], p_privado: !!p.privado,
  }));
}

export async function retirarPublicacion(jugadorId: string, id: number): Promise<void> {
  ok(await supabase.rpc("retirar_publicacion", { p_jugador: jugadorId, p_id: id }));
}

export async function misAvisos(jugadorId: string): Promise<{ tiradas: number; resuelta_at: string | null }> {
  return ok(await supabase.rpc("mis_avisos", { p_jugador: jugadorId })) ?? { tiradas: 0, resuelta_at: null };
}

export async function hilo(jugadorId: string, raiz: number): Promise<Hilo> {
  return ok(await supabase.rpc("get_hilo", { p_jugador: jugadorId, p_raiz: raiz }));
}

/** Las tiradas que le ha pedido el máster (pendientes y de los dos últimos días), vea o no su hilo. */
export async function misTiradas(jugadorId: string): Promise<(Publicacion & { ve_hilo: boolean; tirada_at: string | null })[]> {
  return ok(await supabase.rpc("mis_tiradas", { p_jugador: jugadorId })) ?? [];
}

export async function misHilos(jugadorId: string): Promise<MiHilo[]> {
  return ok(await supabase.rpc("mis_hilos", { p_jugador: jugadorId })) ?? [];
}

/* ------------------------------------------------------------ imágenes -- */

/** Una imagen de la crónica, sin los datos (van aparte, con imagenJugador / imagenMaster). */
export type ImagenPub = { id: number; estado: "pendiente" | "aprobada" | "rechazada"; ancho: number | null; alto: number | null; jugador_id?: string | null };
/** Una imagen ya reducida en el navegador, lista para subir. */
export type ImagenNueva = { datos: string; ancho: number; alto: number };

/** El jugador adjunta una imagen a su publicación recién hecha: queda esperando al máster. */
export async function adjuntarImagen(jugadorId: string, publicacion: number, im: ImagenNueva): Promise<void> {
  ok(await supabase.rpc("adjuntar_imagen", { p_jugador: jugadorId, p_publicacion: publicacion, p_imagen: im.datos, p_ancho: im.ancho, p_alto: im.alto }));
}

/** Los datos de una imagen, si el jugador puede verla. */
export async function imagenJugador(jugadorId: string, id: number): Promise<string | null> {
  return ok(await supabase.rpc("get_imagen", { p_jugador: jugadorId, p_id: id })) ?? null;
}

export async function imagenMaster(id: number): Promise<string | null> {
  const r = ok(await supabase.from("imagenes_pub").select("imagen").eq("id", id).maybeSingle()) as { imagen: string } | null;
  return r?.imagen ?? null;
}

/** Las del máster salen ya aprobadas. */
export async function adjuntarImagenMaster(publicacion: number, im: ImagenNueva): Promise<void> {
  ok(await supabase.from("imagenes_pub").insert({ publicacion_id: publicacion, imagen: im.datos, ancho: im.ancho, alto: im.alto, estado: "aprobada" }));
}

export async function revisarImagen(id: number, estado: "aprobada" | "rechazada"): Promise<void> {
  ok(await supabase.from("imagenes_pub").update({ estado }).eq("id", id));
}

export async function borrarImagen(id: number): Promise<void> {
  ok(await supabase.from("imagenes_pub").delete().eq("id", id));
}

/** Las imágenes que esperan al máster, con de qué publicación son. */
export type ImagenPorAprobar = ImagenPub & { publicacion_id: number; canal_id: number; created_at: string; publicaciones: { autor: string; texto: string; responde_a: number | null } | null };
export async function imagenesPorAprobar(): Promise<ImagenPorAprobar[]> {
  return ok(await supabase.from("imagenes_pub")
    .select("id, estado, ancho, alto, jugador_id, publicacion_id, canal_id, created_at, publicaciones(autor, texto, responde_a)")
    .eq("estado", "pendiente").order("id")) as unknown as ImagenPorAprobar[]; // la publicación es una (muchos a uno), no una lista
}

/** (Máster) Les pone a las publicaciones sus imágenes (todas, también las pendientes). */
async function conImagenes<T extends Publicacion>(ps: T[]): Promise<T[]> {
  if (!ps.length) return ps;
  const ims = ok(await supabase.from("imagenes_pub").select("id, estado, ancho, alto, jugador_id, publicacion_id")
    .in("publicacion_id", ps.map((p) => p.id)).order("id")) as (ImagenPub & { publicacion_id: number })[];
  return ps.map((p) => ({ ...p, imagenes: ims.filter((i) => i.publicacion_id === p.id) }));
}

export async function responderHilo(jugadorId: string, raiz: number, tipo: string, texto: string, con: string[] = [], pnjs: number[] = []): Promise<number> {
  return ok(await supabase.rpc("responder_hilo", { p_jugador: jugadorId, p_raiz: raiz, p_tipo: tipo, p_texto: texto, p_con: con, p_pnjs: pnjs }));
}

/** Tira lo que le ha pedido el máster. Tira el servidor, con su ficha. */
/** Lo que ha salido (lo tira el servidor). cd: solo si el máster la enseña. */
/** oculta: con la ficha secreta, el jugador ve el dado pero no su bonificador ni el total. */
export type ResultadoTirada = { habilidad: string; modo: "d20" | "10" | "20"; dado: number | null; bono: number | null; extra: number; dados: number[] | null; total: number | null; cd: number | null; oculta?: boolean };

export async function tirarPeticion(jugadorId: string, id: number): Promise<ResultadoTirada> {
  return ok(await supabase.rpc("tirar_peticion", { p_jugador: jugadorId, p_id: id }));
}

/* ---------------------------------------- mesa asíncrona: el máster ---- */

/** Lo que cuelga de cada raíz, resumido (cuántas, la última y quién participa). */
function resumir(raices: Publicacion[], respuestas: Publicacion[]): Publicacion[] {
  return raices.map((r) => {
    const h = respuestas.filter((x) => x.responde_a === r.id);
    const ids = new Set([r.jugador_id, r.destinatario, ...(r.con ?? []), ...(r.implicados ?? []), ...h.map((x) => x.jugador_id), ...h.map((x) => x.para)].filter((x): x is string => !!x));
    return {
      ...r,
      respuestas: h.length,
      ultima_at: h.length ? h[h.length - 1].created_at : null,
      participantes: [...ids].map((id) => ({ id, nombre: id })),
    };
  });
}

/** Los hilos de un canal (todo, también lo privado), los 60 últimos, con su resumen. */
export async function cronicaMaster(canal: number, archivados = false): Promise<Publicacion[]> {
  const cerrados = "(resuelta,rechazada,vista)";
  let q = supabase.from("publicaciones").select("*").eq("canal_id", canal).is("responde_a", null);
  q = archivados ? q.filter("estado", "in", cerrados) : q.not("estado", "in", cerrados);
  const raices = await conImagenes((ok(await q.order("id", { ascending: false }).limit(60)) as Publicacion[]).reverse());
  return resumir(raices, await hilosDe(raices.map((r) => r.id)));
}

/** Un hilo entero, para el máster. */
export async function hiloMaster(raiz: number): Promise<Hilo> {
  const [r] = await conImagenes([ok(await supabase.from("publicaciones").select("*").eq("id", raiz).single()) as Publicacion]);
  const respuestas = await conImagenes(await hilosDe([raiz]));
  return { raiz: resumir([r], respuestas)[0], respuestas };
}

/** Meter o sacar a un jugador de un hilo (escena de grupo; ver uno privado). */
export async function implicar(raiz: number, jugadorId: string, si: boolean): Promise<void> {
  ok(await supabase.rpc("implicar", { p_raiz: raiz, p_jugador: jugadorId, p_si: si }));
}

/** Continuar: resultado, respuesta y efectos, sin cerrar el hilo. */
export async function continuarHilo(raiz: number, resultado: string | null, respuesta: string, efectos: EfectoPedido[]): Promise<void> {
  ok(await supabase.rpc("continuar_hilo", { p_raiz: raiz, p_resultado: resultado, p_respuesta: respuesta, p_efectos: efectos }));
}

/** Los hilos abiertos en los canales dados: lo que espera al máster ('pendiente') y lo que espera una tirada ('espera'), con su resumen. */
export async function publicacionesPendientes(canales: number[]): Promise<Publicacion[]> {
  if (!canales.length) return [];
  const raices = await conImagenes(ok(await supabase.from("publicaciones").select("*").in("estado", ["pendiente", "espera"]).in("canal_id", canales).is("responde_a", null).order("id")) as Publicacion[]);
  return resumir(raices, await hilosDe(raices.map((r) => r.id)));
}

/** Lo que cuelga de unas publicaciones (peticiones de tirada y respuestas del máster). */
export async function hilosDe(ids: number[]): Promise<Publicacion[]> {
  if (!ids.length) return [];
  return ok(await supabase.from("publicaciones").select("*").in("responde_a", ids).order("id"));
}

/** Pide una tirada a un jugador. La CD puede ir oculta. */
export async function pedirTirada(id: number, para: string, que: string, modo: "d20" | "10" | "20", extra: number, cd: number | null, cdVisible: boolean, texto: string): Promise<void> {
  ok(await supabase.rpc("pedir_tirada", { p_publicacion: id, p_para: para, p_que: que, p_modo: modo, p_extra: extra, p_cd: cd, p_cd_visible: cdVisible, p_texto: texto }));
}

/** Contestar sin cerrar (una narración que cuelga de la publicación). */
/** pnj: contesta como ese PNJ con ficha (su nombre y su retrato); sin él, como «Narrador». */
export async function contestarPublicacion(id: number, texto: string, autor = "Narrador", pnj: string | null = null): Promise<number> {
  return ok(await supabase.rpc("contestar_publicacion", { p_publicacion: id, p_texto: texto, p_autor: autor, p_pnj: pnj }));
}

/** Con `que` ('d20' o 'dados:NdM'), la base de datos tira al insertar (un PNJ no tiene ficha). */
/** pnj: habla un PNJ con ficha (la publicación lleva su jugador_id: su retrato y su color; sigue siendo del máster). */
export async function publicarComoMaster(canal: number, autor: string, tipo: string, texto: string, privado = false, que: string | null = null, extra = 0, pnj: string | null = null): Promise<number> {
  const r = ok(await supabase.from("publicaciones").insert({ canal_id: canal, autor, tipo, texto, privado, origen: "master", que, extra, jugador_id: pnj }).select("id").single()) as { id: number };
  return r.id;
}

export async function borrarPublicacion(id: number): Promise<void> {
  ok(await supabase.from("publicaciones").delete().eq("id", id));
}

export type EfectoPedido = { jugador: string; oro?: number; objetos?: ObjetoDado[]; traspasos?: { inventario_id: number; cantidad: number }[] };

/** El jugador corrige el texto de lo suyo (escrito en la app). */
export async function editarPublicacion(jugadorId: string, id: number, texto: string): Promise<void> {
  ok(await supabase.rpc("editar_publicacion", { p_jugador: jugadorId, p_id: id, p_texto: texto }));
}

/** El máster corrige el texto de cualquier publicación de su campaña. */
export async function editarPublicacionMaster(id: number, texto: string): Promise<void> {
  ok(await supabase.rpc("editar_publicacion_master", { p_id: id, p_texto: texto }));
}

export async function resolverPublicacion(id: number, estado: "resuelta" | "rechazada" | "vista", resultado: string | null, respuesta: string, efectos: EfectoPedido[], cd: number | null): Promise<void> {
  ok(await supabase.rpc("resolver_publicacion", { p_id: id, p_estado: estado, p_resultado: resultado, p_respuesta: respuesta, p_efectos: efectos, p_cd: cd }));
}

/** El máster tira por el jugador (la publicación no traía tirada). Tira el servidor. */
export async function tirarEnPublicacion(id: number, que: string, modo: "d20" | "10" | "20", extra: number): Promise<void> {
  ok(await supabase.rpc("tirar_en_publicacion", { p_id: id, p_que: que, p_modo: modo, p_extra: extra }));
}

export async function guardarCanal(c: Partial<Canal> & { campana_id: string; nombre: string }): Promise<void> {
  if (c.id) ok(await supabase.from("canales").update(c).eq("id", c.id));
  else ok(await supabase.from("canales").insert(c));
}

/* Fondo del canal: una imagen que sube el máster (tabla canales_fondo). En
   canales.fondo_v, cuándo cambió (null: sin fondo). */
export async function fondoCanal(canal: number): Promise<string | null> {
  return ok(await supabase.rpc("get_fondo_canal", { p_canal: canal })) ?? null;
}
export async function ponerFondoCanal(canal: number, imagen: string): Promise<void> {
  ok(await supabase.from("canales_fondo").upsert({ canal_id: canal, imagen, updated_at: new Date().toISOString() }));
}
export async function quitarFondoCanal(canal: number): Promise<void> {
  ok(await supabase.from("canales_fondo").delete().eq("canal_id", canal));
}

/** Pendientes de la crónica por jugador (para la portada del biombo). */
export async function pendientesCronica(canales: number[]): Promise<{ jugador_id: string | null; canal_id: number }[]> {
  if (!canales.length) return [];
  return ok(await supabase.from("publicaciones").select("jugador_id, canal_id").eq("estado", "pendiente").in("canal_id", canales));
}

/** (Máster) ¿Se juega por escrito? ¿Ficha secreta? (null: no cambia). La Hermandad no se toca desde aquí. */
export async function ajustarCampana(id: string, asincrona: boolean | null, fichaSecreta: boolean | null): Promise<void> {
  ok(await supabase.rpc("ajustar_campana", { p_campana: id, p_asincrona: asincrona, p_ficha_secreta: fichaSecreta }));
}

/* -------------------------------------------------------------- reglas -- */

/** Un apartado de las reglas de la campaña (texto con formato: negrita, listas, tablas…). */
export type Regla = { id: number; titulo: string; texto: string; categoria: string | null; updated_at: string };
/** clave: los del compendio de PF1e (reglas/*.md, scripts/reglas-subir.mjs); null, los escritos a mano. */
export type ReglaMaster = Regla & { orden: number; visible: boolean; clave: string | null };

/** Lo que lee el jugador: los apartados visibles, en orden. */
export async function reglasJugador(jugadorId: string): Promise<Regla[]> {
  return ok(await supabase.rpc("get_reglas", { p_jugador: jugadorId })) ?? [];
}

export async function reglasMaster(): Promise<ReglaMaster[]> {
  return ok(await supabase.from("reglas").select("id, titulo, texto, categoria, clave, orden, visible, updated_at")
    .eq("campana_id", campanaMaster()).order("orden").order("id")) ?? [];
}

export async function guardarRegla(r: { id?: number; titulo: string; texto: string; categoria: string | null; orden: number; visible: boolean }): Promise<void> {
  const fila = { campana_id: campanaMaster(), titulo: r.titulo, texto: r.texto, categoria: r.categoria, orden: r.orden, visible: r.visible };
  if (r.id) ok(await supabase.from("reglas").update(fila).eq("id", r.id));
  else ok(await supabase.from("reglas").insert(fila));
}

/** Cambia el orden de varios apartados a la vez (subir o bajar uno). */
export async function ordenarReglas(orden: { id: number; orden: number }[]): Promise<void> {
  for (const r of orden) ok(await supabase.from("reglas").update({ orden: r.orden }).eq("id", r.id));
}

export async function borrarRegla(id: number): Promise<void> {
  ok(await supabase.from("reglas").delete().eq("id", id));
}

/* --------------------------------------------------------------- ritmo -- */

/** A quién espera un hilo abierto y desde cuándo (lo calcula el servidor: espera_hilo). */
export type EsperaPj = { id: string; nombre: string; desde: string; por: "tirada" | "respuesta"; peticion?: number };
export type Espera = { master: { desde: string } | null; pj: EsperaPj[]; plazo_horas: number };
export type RitmoHilo = { id: number; canal_id: number; autor: string; texto: string; estado: string; privado: boolean; master_dentro: boolean; espera: Espera };
export type RitmoJugador = {
  id: string; nombre: string; jugador: string;
  visto_at: string | null;   // la última vez que abrió la app
  escrito_at: string | null; // lo último que escribió
  avisos: boolean;           // tiene las notificaciones activadas en algún móvil
  ordenes: string | null; ordenes_at: string | null;
};
export type Ritmo = { plazo_horas: number; hilos: RitmoHilo[]; jugadores: RitmoJugador[] };
export type Ordenes = { texto: string; updated_at: string };

/** El jugador ha abierto la app (el servidor lo apunta como mucho cada 5 minutos). */
export async function marcarVisto(jugadorId: string): Promise<void> {
  ok(await supabase.rpc("marcar_visto", { p_jugador: jugadorId }));
}

export async function misOrdenes(jugadorId: string): Promise<Ordenes | null> {
  return ok(await supabase.rpc("get_mis_ordenes", { p_jugador: jugadorId })) ?? null;
}

export async function ponerOrdenes(jugadorId: string, texto: string): Promise<void> {
  ok(await supabase.rpc("poner_ordenes", { p_jugador: jugadorId, p_texto: texto }));
}

/** (Máster) Las órdenes permanentes de varios jugadores. */
export async function ordenesDe(ids: string[]): Promise<(Ordenes & { jugador_id: string })[]> {
  if (!ids.length) return [];
  return ok(await supabase.from("ordenes").select("jugador_id, texto, updated_at").in("jugador_id", ids)) ?? [];
}

/** (Máster) Hilos que esperan a alguien, y cómo anda cada jugador. */
export async function ritmo(): Promise<Ritmo> {
  return ok(await supabase.rpc("ritmo", { p_campana: campanaMaster() }));
}

export async function ponerPlazo(horas: number): Promise<void> {
  ok(await supabase.rpc("poner_plazo", { p_campana: campanaMaster(), p_horas: horas }));
}

export async function esperaHiloMaster(raiz: number): Promise<Espera | null> {
  return ok(await supabase.rpc("espera_hilo_master", { p_raiz: raiz })) ?? null;
}

/** (Máster) Tira una petición por el PJ que no llega, con su ficha. */
export async function tirarPorJugador(peticion: number): Promise<void> {
  ok(await supabase.rpc("tirar_por_jugador", { p_id: peticion }));
}

/* ------------------------------------------------------- tiempo libre ---- */

export type Actividad = "fabricar" | "magico" | "trabajar" | "investigar" | "descansar" | "otra";
export type Periodo = { id: number; titulo: string; semanas: number; nota: string; abierto: boolean; created_at: string; cerrado_at: string | null };
/** Nombre y bonificador de la tirada (lo calcula el servidor con la ficha). */
export type InfoTirada = { nombre: string; bono: number | null; error?: string } | null;
export type Semana = {
  id: number; periodo_id: number; jugador_id: string; semana: number;
  actividad: Actividad; detalle: string; proyecto_id: number | null; que: string | null; que_info: InfoTirada; modo: "d20" | "10";
  estado: "pendiente" | "devuelta" | "resuelta" | "anulada";
  habilidad: string | null; dado: number | null; bono: number | null; tirada: number | null;
  resultado: string | null; oro: number | null; nota_master: string | null; resuelta_at: string | null; updated_at: string;
  tirada_oculta?: boolean; // con la ficha secreta: tirada, pero sin el número
};
/** precio en po (de mercado o base); avance en pp (mundano) o po de precio base (mágico); materiales: po que faltan por pagar. */
export type Proyecto = {
  id: number; jugador_id: string; nombre: string; ingles: string | null; tipo: "mundano" | "magico";
  que: string; que_info: InfoTirada; precio: number; cd: number; cantidad: number; deprisa: boolean;
  materiales: number; pagado: number; avance: number;
  estado: "en_curso" | "terminado" | "fallido" | "maldito" | "abandonado"; created_at: string; terminado_at: string | null;
};
export type MiTiempoLibre = { periodo: Periodo | null; semanas: Semana[]; proyectos: Proyecto[]; oro: number };
export type TiempoLibreMaster = {
  periodo: Periodo | null; semanas: Semana[]; proyectos: Proyecto[];
  jugadores: { id: string; nombre: string; jugador: string; oro: number }[]; pasados: Periodo[];
};
export type DatosProyecto = { nombre: string; tipo: Proyecto["tipo"]; que: string; precio: number; cd: number; cantidad: number; deprisa: boolean; ingles: string };
export type DatosSemana = { actividad: Actividad; detalle: string; proyecto: number | null; que: string | null; modo: "d20" | "10" };

export async function miTiempoLibre(jugadorId: string): Promise<MiTiempoLibre> {
  return ok(await supabase.rpc("get_tiempo_libre", { p_jugador: jugadorId }));
}

export async function crearProyecto(jugadorId: string, d: DatosProyecto): Promise<number> {
  return ok(await supabase.rpc("crear_proyecto", {
    p_jugador: jugadorId, p_nombre: d.nombre, p_tipo: d.tipo, p_que: d.que, p_precio: d.precio, p_cd: d.cd,
    p_cantidad: d.cantidad, p_deprisa: d.deprisa, p_ingles: d.ingles,
  }));
}

export async function cambiarProyecto(jugadorId: string, id: number, d: DatosProyecto): Promise<void> {
  ok(await supabase.rpc("cambiar_proyecto", {
    p_jugador: jugadorId, p_id: id, p_nombre: d.nombre, p_que: d.que, p_precio: d.precio, p_cd: d.cd,
    p_cantidad: d.cantidad, p_deprisa: d.deprisa, p_ingles: d.ingles,
  }));
}

export async function abandonarProyecto(jugadorId: string, id: number): Promise<void> {
  ok(await supabase.rpc("abandonar_proyecto", { p_jugador: jugadorId, p_id: id }));
}

export async function ponerSemana(jugadorId: string, periodo: number, semana: number, d: DatosSemana): Promise<void> {
  ok(await supabase.rpc("poner_semana", {
    p_jugador: jugadorId, p_periodo: periodo, p_semana: semana, p_actividad: d.actividad, p_detalle: d.detalle,
    p_proyecto: d.proyecto, p_que: d.que, p_modo: d.modo,
  }));
}

export async function quitarSemana(jugadorId: string, periodo: number, semana: number): Promise<void> {
  ok(await supabase.rpc("quitar_semana", { p_jugador: jugadorId, p_periodo: periodo, p_semana: semana }));
}

/** (Máster) El periodo abierto, todas sus semanas, los proyectos y el historial. */
export async function tiempoLibreMaster(): Promise<TiempoLibreMaster> {
  return ok(await supabase.rpc("tiempo_libre_master", { p_campana: campanaMaster() }));
}

/** (Máster) Las semanas resueltas de un periodo cerrado. */
export async function tiempoLibrePasado(id: number): Promise<(Semana & { nombre: string; proyecto: string | null })[]> {
  return ok(await supabase.rpc("tiempo_libre_pasado", { p_id: id })) ?? [];
}

export async function abrirTiempoLibre(titulo: string, semanas: number, nota: string): Promise<number> {
  return ok(await supabase.rpc("abrir_tiempo_libre", { p_campana: campanaMaster(), p_titulo: titulo, p_semanas: semanas, p_nota: nota }));
}

export async function cambiarTiempoLibre(id: number, titulo: string, semanas: number, nota: string): Promise<void> {
  ok(await supabase.rpc("cambiar_tiempo_libre", { p_id: id, p_titulo: titulo, p_semanas: semanas, p_nota: nota }));
}

export async function cerrarTiempoLibre(id: number): Promise<void> {
  ok(await supabase.rpc("cerrar_tiempo_libre", { p_id: id }));
}

/** (Máster) Aprobar y tirar. oro: un extra (premio o gasto); nota: lo que le cuenta al jugador. */
export async function resolverSemanas(semanas: { id: number; nota?: string; oro?: number }[]): Promise<{ id: number; resultado: string | null }[]> {
  return ok(await supabase.rpc("resolver_semanas", { p_semanas: semanas }));
}

export async function devolverSemana(id: number, nota: string): Promise<void> {
  ok(await supabase.rpc("devolver_semana", { p_id: id, p_nota: nota }));
}

/** (Máster) Corregir un proyecto; lo que vaya en null no cambia. */
export async function ajustarProyecto(id: number, d: Partial<{ nombre: string; que: string; precio: number; cd: number; cantidad: number; deprisa: boolean; materiales: number; avance: number; estado: Proyecto["estado"] }>): Promise<void> {
  ok(await supabase.rpc("ajustar_proyecto", {
    p_id: id, p_nombre: d.nombre ?? null, p_que: d.que ?? null, p_precio: d.precio ?? null, p_cd: d.cd ?? null,
    p_cantidad: d.cantidad ?? null, p_deprisa: d.deprisa ?? null, p_materiales: d.materiales ?? null,
    p_avance: d.avance ?? null, p_estado: d.estado ?? null,
  }));
}

/* ------------------------------------------------- memoria de la campaña ---- */

/** La escena de un hilo: dónde, cuándo, quién está, tiempo y luz, y «Hasta ahora…». */
export type EstadoHilo = {
  raiz_id: number; lugar: string; momento: string; presentes: string; ambiente: string;
  resumen: string; resumen_at: string | null; resumen_hasta: number | null; updated_at: string;
};
export type EstadoHiloMaster = { estado: EstadoHilo | null; anterior: EstadoHilo | null; respuestas: number; desde_resumen: number };
export type DatosEstadoHilo = Pick<EstadoHilo, "lugar" | "momento" | "presentes" | "ambiente" | "resumen">;

export async function estadoHilo(jugadorId: string, raiz: number): Promise<EstadoHilo | null> {
  return ok(await supabase.rpc("get_estado_hilo", { p_jugador: jugadorId, p_raiz: raiz })) ?? null;
}

export async function estadoHiloMaster(raiz: number): Promise<EstadoHiloMaster> {
  return ok(await supabase.rpc("estado_hilo_master", { p_raiz: raiz }));
}

export async function ponerEstadoHilo(raiz: number, d: DatosEstadoHilo): Promise<void> {
  ok(await supabase.rpc("poner_estado_hilo", {
    p_raiz: raiz, p_lugar: d.lugar, p_momento: d.momento, p_presentes: d.presentes, p_ambiente: d.ambiente, p_resumen: d.resumen,
  }));
}

export type NotaConocido = { jugador_id: string; nombre: string; color: string | null; texto: string; updated_at: string };
/** Un PNJ de «Quién es quién». retrato: si tiene uno propio (se pide aparte); jugador_id: PNJ con ficha (su retrato). */
export type Conocido = {
  id: number; nombre: string; quien: string; descripcion: string; donde: string; grupo: string; orden: number;
  jugador_id: string | null; retrato: boolean; solo?: boolean; created_at: string; updated_at: string; notas: NotaConocido[];
};
export type ConocidoMaster = Conocido & { campana_id: string; visible: boolean; para: string[]; pnj_id: number | null };
export type ConocidosMaster = {
  conocidos: ConocidoMaster[];
  pnjs: { id: number; nombre: string; descripcion: string | null; canal: string; jugador_id: string | null }[];
  fichas: { id: string; nombre: string }[];
};
export type DatosConocido = {
  id?: number; nombre: string; quien: string; descripcion: string; donde: string; grupo: string;
  visible: boolean; para: string[]; orden?: number; pnj_id?: number | null; jugador_id?: string | null;
};

export async function conocidos(jugadorId: string): Promise<Conocido[]> {
  return ok(await supabase.rpc("get_conocidos", { p_jugador: jugadorId })) ?? [];
}

export async function retratoConocido(jugadorId: string, id: number): Promise<string | null> {
  return ok(await supabase.rpc("get_retrato_conocido", { p_jugador: jugadorId, p_id: id })) ?? null;
}

/** Texto vacío: borra la nota. */
export async function ponerNotaConocido(jugadorId: string, id: number, texto: string): Promise<void> {
  ok(await supabase.rpc("poner_nota_conocido", { p_jugador: jugadorId, p_id: id, p_texto: texto }));
}

export async function conocidosMaster(): Promise<ConocidosMaster> {
  return ok(await supabase.rpc("conocidos_master", { p_campana: campanaMaster() }));
}

export async function retratoConocidoMaster(id: number): Promise<string | null> {
  const r = ok(await supabase.from("conocidos_retratos").select("imagen").eq("conocido_id", id).maybeSingle()) as { imagen: string } | null;
  return r?.imagen ?? null;
}

export async function guardarConocido(d: DatosConocido): Promise<number> {
  return ok(await supabase.rpc("guardar_conocido", { p_campana: campanaMaster(), p: d }));
}

export async function borrarConocido(id: number): Promise<void> {
  ok(await supabase.rpc("borrar_conocido", { p_id: id }));
}

/** Imagen vacía: quita el retrato. */
export async function ponerRetratoConocido(id: number, imagen: string | null): Promise<void> {
  ok(await supabase.rpc("poner_retrato_conocido", { p_id: id, p_imagen: imagen ?? "" }));
}

/* --------------------------------------------------------- votaciones --- */
/** Una votación con plazo (cuelga de una narración del máster). votos: null mientras es secreta y abierta. */
export type VotoVisto = { jugador_id: string; nombre: string; color: string | null; opcion: number; nota: string; updated_at: string };
export type Votacion = {
  id: number; publicacion_id: number; raiz_id: number; intro: string; pregunta: string; opciones: string[];
  secreta: boolean; cierra_at: string; cerrada_at: string | null; ganadora: number | null; created_at: string;
  votantes: { id: string; nombre: string; color: string | null; ha_votado: boolean }[];
  votos: VotoVisto[] | null;
  mi_voto: { opcion: number; nota: string } | null;
  puedo: boolean;
};
export type MiVotacion = { id: number; raiz_id: number; pregunta: string; cierra_at: string; votado: boolean };
export type VotacionAbierta = { id: number; raiz_id: number; pregunta: string; cierra_at: string; votos: number; votantes: number };
export type NuevaVotacion = { intro: string; pregunta: string; opciones: string[]; cierra: string; votantes: string[]; secreta: boolean };

export async function votacionesHilo(jugadorId: string, raiz: number): Promise<Votacion[]> {
  return ok(await supabase.rpc("get_votaciones", { p_jugador: jugadorId, p_raiz: raiz })) ?? [];
}
export async function misVotaciones(jugadorId: string): Promise<MiVotacion[]> {
  return ok(await supabase.rpc("mis_votaciones", { p_jugador: jugadorId })) ?? [];
}
/** opcion null: quita el voto. */
export async function votar(jugadorId: string, id: number, opcion: number | null, nota = ""): Promise<void> {
  ok(await supabase.rpc("votar", { p_jugador: jugadorId, p_votacion: id, p_opcion: opcion, p_nota: nota }));
}
/** En un hilo (raiz) o abriendo uno en el canal. Devuelve la publicación. */
export async function crearVotacion(canal: number | null, raiz: number | null, v: NuevaVotacion): Promise<number> {
  return ok(await supabase.rpc("crear_votacion", {
    p_canal: canal, p_raiz: raiz, p_intro: v.intro, p_pregunta: v.pregunta, p_opciones: v.opciones,
    p_cierra: v.cierra, p_votantes: v.votantes, p_secreta: v.secreta,
  }));
}
export async function votacionesHiloMaster(raiz: number): Promise<Votacion[]> {
  return ok(await supabase.rpc("votaciones_hilo_master", { p_raiz: raiz })) ?? [];
}
export async function votacionesAbiertas(): Promise<VotacionAbierta[]> {
  return ok(await supabase.rpc("votaciones_abiertas", { p_campana: campanaMaster() })) ?? [];
}
export async function cambiarPlazoVotacion(id: number, cierra: string): Promise<void> {
  ok(await supabase.rpc("cambiar_plazo_votacion", { p_votacion: id, p_cierra: cierra }));
}
/** ganadora: número de la opción (desde 1) o null (sin decidir). publicar: el resultado, como narración en el hilo. */
export async function cerrarVotacion(id: number, ganadora: number | null, publicar: boolean, texto: string): Promise<void> {
  ok(await supabase.rpc("cerrar_votacion", { p_votacion: id, p_ganadora: ganadora, p_publicar: publicar, p_texto: texto }));
}

/* ------------------------------------------------ imágenes del trasfondo -- */
/** El máster sube una imagen para la ficha (va en el texto como `![pie](imagen:id)`). */
export async function subirImagenFicha(jugadorId: string, im: ImagenNueva): Promise<number> {
  return ok(await supabase.rpc("subir_imagen_ficha", { p_jugador: jugadorId, p_imagen: im.datos, p_ancho: im.ancho, p_alto: im.alto }));
}
export async function imagenFichaJugador(jugadorId: string, id: number): Promise<string | null> {
  return ok(await supabase.rpc("get_imagen_ficha", { p_jugador: jugadorId, p_id: id })) ?? null;
}
export async function imagenFichaMaster(id: number): Promise<string | null> {
  const r = ok(await supabase.from("fichas_imagenes").select("imagen").eq("id", id).maybeSingle()) as { imagen: string } | null;
  return r?.imagen ?? null;
}
