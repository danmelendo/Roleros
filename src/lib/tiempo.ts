/* Tiempo libre entre misiones: nombres de las actividades y cuentas de los
   proyectos para enseñarlas. Las cuentas que valen las hace el servidor
   (resolver_semanas), con las mismas reglas. */
import type { Actividad, FichaDatos, Proyecto, Semana } from "./api";
import { esObjeto } from "./ficha";
import { cuenta } from "./tiradas";

export const ACTIVIDADES: { id: Actividad; nombre: string; icono: string; ayuda: string }[] = [
  { id: "fabricar", nombre: "Fabricar", icono: "⚒", ayuda: "Avanzar un proyecto de Artesanía: una prueba por semana." },
  { id: "magico", nombre: "Objeto mágico", icono: "✨", ayuda: "Avanzar un objeto mágico (hace falta la dote de creación): 1.000 po de precio base por día." },
  { id: "trabajar", nombre: "Trabajar", icono: "🪙", ayuda: "Ganar dinero con Profesión, Artesanía o Interpretar." },
  { id: "investigar", nombre: "Investigar", icono: "🔎", ayuda: "Buscar información, estudiar, preguntar por ahí. Lo que encuentre te lo cuenta el máster." },
  { id: "descansar", nombre: "Descansar", icono: "🛏", ayuda: "Recuperarse de heridas y achaques." },
  { id: "otra", nombre: "Otra cosa", icono: "✦", ayuda: "Entrenar, hacer contactos, rezar, cortejar… Cuéntaselo al máster." },
];
export const actividad = (id: Actividad) => ACTIVIDADES.find((a) => a.id === id) ?? ACTIVIDADES[ACTIVIDADES.length - 1];

export const ESTADO_PROYECTO: Record<Proyecto["estado"], string> = {
  en_curso: "En marcha", terminado: "✓ Terminado", fallido: "✗ Fallido", maldito: "☠ Salió maldito", abandonado: "Abandonado",
};

/** 1500 → «1.500» (siempre con punto de millar). */
export const cifra = (n: number) => {
  const [ent, dec] = (Math.round(Number(n) * 100) / 100).toFixed(2).split(".");
  const d = dec.replace(/0+$/, "");
  return `${ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${d ? `,${d}` : ""}`;
};
const veces = (n: number, uno: string, varios: string) => `${cifra(n)} ${n === 1 ? uno : varios}`;

/** Lo que hay que avanzar: pp (mundano) o po de precio base (mágico). */
export const objetivo = (p: Pick<Proyecto, "tipo" | "precio">) => (p.tipo === "mundano" ? p.precio * 10 : p.precio);
export const unidad = (p: Pick<Proyecto, "tipo">) => (p.tipo === "mundano" ? "pp" : "po");
export const cdEfectiva = (p: Pick<Proyecto, "tipo" | "cd" | "deprisa">) => p.cd + (p.deprisa ? (p.tipo === "mundano" ? 10 : 5) : 0);
export const materialesDe = (tipo: Proyecto["tipo"], precio: number) => Math.round((precio / (tipo === "mundano" ? 3 : 2)) * 100) / 100;

/** Una frase con lo que le queda tomando 10. bono = null: no se sabe. */
export function estimar(p: Pick<Proyecto, "tipo" | "precio" | "cd" | "deprisa" | "avance">, bono: number | null): string {
  const cd = cdEfectiva(p);
  const falta = Math.max(objetivo(p) - p.avance, 0);
  if (p.tipo === "magico") {
    const semanas = Math.max(1, Math.ceil(falta / (p.deprisa ? 14000 : 7000)));
    const t10 = bono === null ? null : 10 + bono;
    return `${veces(semanas, "semana", "semanas")} de trabajo y, al acabar, una prueba contra CD ${cd}`
      + (t10 === null ? "." : t10 >= cd ? `: tomando 10 sacas ${t10} y la pasas.` : `: tomando 10 sacas ${t10} y no llegas.`);
  }
  if (bono === null) return `Una prueba por semana contra CD ${cd}.`;
  const t10 = 10 + bono;
  if (t10 < cd) return `Tomando 10 sacas ${t10} contra CD ${cd}: no llegas. Tendrás que tirar el dado.`;
  const porSemana = t10 * cd;
  return `Tomando 10 (${t10} × CD ${cd}) avanzas ${cifra(porSemana)} pp por semana: ${veces(Math.max(1, Math.ceil(falta / porSemana)), "semana", "semanas")}.`;
}

/** «Artesanía: toma 10: 10 +4 = 14». Con la ficha secreta, «Artesanía: 14 + ? = ?». */
export function lineaTirada(s: Pick<Semana, "habilidad" | "dado" | "bono" | "tirada" | "modo" | "tirada_oculta">): string | null {
  if (s.tirada === null && s.tirada_oculta && s.dado !== null) {
    return `${s.habilidad ?? "Tirada"}: ${s.modo === "10" ? "toma 10: " : ""}${s.dado} + ? = ?`;
  }
  if (s.tirada === null || s.dado === null) return null;
  return `${s.habilidad ?? "Tirada"}: ${cuenta(s.dado, s.bono ?? 0, 0, s.modo)} = ${s.tirada}`;
}

/** La habilidad de la que es copia una clave de la ficha (artesania-2 → artesania). */
export function baseDe(ficha: FichaDatos | null | undefined, que: string): string {
  const k = que.replace(/^hab:/, "");
  const hab = esObjeto(ficha?.habilidades) ? (ficha!.habilidades as Record<string, unknown>) : {};
  const h = hab[k];
  return esObjeto(h) && typeof (h as { base?: unknown }).base === "string" ? (h as { base: string }).base : k;
}
