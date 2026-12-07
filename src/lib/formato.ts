import type { EstadoAccion, ObjetoDado, TipoAccion } from "./api";

export const TIPOS: { id: TipoAccion; nombre: string; pista: string }[] = [
  { id: "compra", nombre: "Comprar", pista: "¿Qué quieres comprar y dónde? Cuánto estás dispuesto a pagar." },
  { id: "entrenar", nombre: "Entrenar", pista: "¿Qué practicas y con quién?" },
  { id: "investigar", nombre: "Investigar", pista: "¿Qué quieres averiguar y a quién o dónde preguntas?" },
  { id: "carta_pnj", nombre: "Escribir a alguien", pista: "¿A quién escribes y qué le dices?" },
  { id: "otro", nombre: "Otra cosa", pista: "Cuéntale al máster qué haces." },
];

export const nombreTipo = (t: TipoAccion) => TIPOS.find((x) => x.id === t)?.nombre ?? t;

export const ESTADOS: Record<EstadoAccion, string> = {
  pendiente: "Pendiente",
  resuelta: "Resuelta",
  rechazada: "Rechazada",
};

/** El oro se guarda en po con decimales (87,63); se enseña en monedas:
    piezas de oro, de plata (1 po = 10 pp) y de cobre (1 pp = 10 pc). */
export function monedas(n: number | string | null | undefined): { po: number; pp: number; pc: number } {
  const cobre = Math.round(Math.abs(Number(n ?? 0)) * 100);
  return { po: Math.floor(cobre / 100), pp: Math.floor((cobre % 100) / 10), pc: cobre % 10 };
}

/** "87 po · 6 pp · 3 pc" (sin las que estén a cero). */
export function oro(n: number | string | null | undefined): string {
  const { po, pp, pc } = monedas(n);
  const partes = [po ? `${po.toLocaleString("es-ES")} po` : "", pp ? `${pp} pp` : "", pc ? `${pc} pc` : ""].filter(Boolean);
  return partes.length ? partes.join(" · ") : "0 po";
}

/** De monedas a po (lo que se guarda). */
export const aPo = (po: number, pp: number, pc: number) => Math.round((po + pp / 10 + pc / 100) * 100) / 100;

export function oroConSigno(n: number | string): string {
  const v = Number(n);
  return `${v > 0 ? "+" : "−"}${oro(Math.abs(v))}`;
}

export const objetosTexto = (objs: ObjetoDado[]) =>
  objs.map((o) => (o.cantidad > 1 ? `${o.item} ×${o.cantidad}` : o.item)).join(", ");

const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

/** "hace 5 minutos", "ayer", "hace 3 días"… */
export function haceCuanto(iso: string): string {
  const seg = (new Date(iso).getTime() - Date.now()) / 1000;
  const tramos: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60],
  ];
  for (const [u, s] of tramos) if (Math.abs(seg) >= s) return rtf.format(Math.round(seg / s), u);
  return "ahora mismo";
}
