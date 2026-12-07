/* Tipos de publicación de la crónica (campañas que juegan por escrito).
   El jugador solo dice lo que quiere hacer: charla y pensamiento quedan
   libres, y lo demás espera al máster, que decide (pide tirada, contesta o
   resuelve). Las tiradas las pide el máster y las tira el servidor. Discord usa los mismos prefijos
   ("accion: …", "comercio: …") en supabase/functions/discord. */

export type TipoPub =
  | "pensamiento" | "charla" | "accion" | "entre_pj" | "comercio" | "trueque"
  | "prueba" | "entrenamiento" | "artesania" | "profesion" | "investigar" | "narracion" | "peticion";

export type DefTipo = {
  id: TipoPub;
  nombre: string;
  pista: string;
  master: "siempre" | "nunca";
  soloMaster?: boolean;
};

export const TIPOS_PUB: DefTipo[] = [
  { id: "charla", nombre: "Charla", pista: "Lo que dice tu personaje, en voz alta.", master: "nunca" },
  { id: "pensamiento", nombre: "Pensamiento", pista: "Lo que piensa y no dice.", master: "nunca" },
  { id: "accion", nombre: "Acción", pista: "Lo que intenta hacer tu personaje.", master: "siempre" },
  { id: "comercio", nombre: "Comercio", pista: "Qué quieres comprar o vender, a quién y por cuánto.", master: "siempre" },
  { id: "trueque", nombre: "Trueque", pista: "Qué ofreces y qué pides a cambio.", master: "siempre" },
  { id: "entrenamiento", nombre: "Entrenamiento", pista: "Qué quieres practicar, con quién y cuánto tiempo.", master: "siempre" },
  { id: "artesania", nombre: "Artesanía", pista: "Qué quieres fabricar, con qué materiales y cuánto tiempo.", master: "siempre" },
  { id: "profesion", nombre: "Profesión", pista: "En qué quieres trabajar y dónde.", master: "siempre" },
  { id: "investigar", nombre: "Investigar", pista: "Qué quieres averiguar y a quién o dónde preguntas.", master: "siempre" },
  // Solo el máster (y lo viejo, que aún puede salir en la crónica). «Con otro
  // personaje» ya no se elige: cualquier tipo va «con» quien se marque.
  { id: "entre_pj", nombre: "Con otro personaje", pista: "", master: "siempre", soloMaster: true },
  { id: "narracion", nombre: "Narración", pista: "Lo que cuenta el máster.", master: "nunca", soloMaster: true },
  { id: "peticion", nombre: "Tirada pedida", pista: "", master: "nunca", soloMaster: true },
  { id: "prueba", nombre: "Prueba", pista: "", master: "nunca", soloMaster: true },
];

export const defTipo = (t: string) => TIPOS_PUB.find((x) => x.id === t);
export const nombreTipoPub = (t: string) => defTipo(t)?.nombre ?? t;

export type Resultado = "exito" | "parcial" | "fallo" | "sin_tirada";
export const RESULTADOS: { id: Resultado; nombre: string }[] = [
  { id: "exito", nombre: "Éxito" },
  { id: "parcial", nombre: "Éxito parcial" },
  { id: "fallo", nombre: "Fallo" },
  { id: "sin_tirada", nombre: "Sin tirada" },
];
export const nombreResultado = (r: string | null) => RESULTADOS.find((x) => x.id === r)?.nombre ?? null;

export const ESTADOS_PUB: Record<string, string> = {
  pendiente: "Espera al máster",
  espera: "Espera una tirada",
  resuelta: "Resuelta",
  rechazada: "Rechazada",
};

export type EstadoMision = "abierta" | "en_curso" | "cumplida" | "fallida";
export const ESTADOS_MISION: Record<EstadoMision, string> = {
  abierta: "Abierta",
  en_curso: "En curso",
  cumplida: "Cumplida",
  fallida: "Fallida",
};
