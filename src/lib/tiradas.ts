/* Qué puede tirar un personaje, con su bonificador, leído de su ficha.
   Aquí solo es para enseñarlo y elegir: la tirada y el bonificador que valen
   los pone el servidor (publicacion_tirada / hacer_tirada), con la ficha guardada. */
import type { FichaDatos } from "./api";
import { CORTO, copiasDe, esObjeto, HABILIDADES, modificador, type Atributo, type DatosHabilidad } from "./ficha";

export type Modo = "d20" | "10" | "20";
export type OpcionTirada = { que: string; nombre: string; bono: number | null; grupo: string; tomar: boolean };

const SALVACIONES: [string, string][] = [["fort", "Fortaleza"], ["ref", "Reflejos"], ["vol", "Voluntad"]];
const ATRIBUTOS: [Atributo, string][] = [["fue", "Fuerza"], ["des", "Destreza"], ["con", "Constitución"], ["int", "Inteligencia"], ["sab", "Sabiduría"], ["car", "Carisma"]];
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

/** Todas las tiradas posibles. `bono = null`: no se puede (sin rangos o sin dato en la ficha). */
export function opcionesTirada(f: FichaDatos | null | undefined): OpcionTirada[] {
  const d = f ?? {};
  const hab = esObjeto(d.habilidades) ? d.habilidades : {};
  const out: OpcionTirada[] = [];
  for (const def of HABILIDADES) {
    for (const k of [def.clave, ...(def.abierta ? copiasDe(def.clave, hab) : [])]) {
      const h = esObjeto(hab[k]) ? (hab[k] as DatosHabilidad) : undefined;
      if (k !== def.clave && !h) continue;
      out.push({
        que: `hab:${k}`,
        nombre: h?.detalle ? `${def.nombre} (${h.detalle})` : def.nombre,
        bono: num(h?.total),
        grupo: "Habilidades",
        tomar: true,
      });
    }
  }
  const sa = esObjeto(d.salvaciones) ? d.salvaciones : {};
  for (const [k, n] of SALVACIONES) out.push({ que: `salv:${k}`, nombre: n, bono: num(sa[k]), grupo: "Salvaciones", tomar: false });
  const at = esObjeto(d.atributos) ? d.atributos : {};
  for (const [k, n] of ATRIBUTOS) out.push({ que: `car:${k}`, nombre: `${n} (${CORTO[k]})`, bono: modificador(at[k]), grupo: "Características", tomar: true });
  const co = esObjeto(d.combate) ? d.combate : {};
  const bab = num(co.bab);
  const fue = modificador(at.fue), des = modificador(at.des);
  out.push({ que: "ataque:cac", nombre: "Ataque cuerpo a cuerpo", bono: bab !== null && fue !== null ? bab + fue : null, grupo: "Combate", tomar: false });
  out.push({ que: "ataque:dist", nombre: "Ataque a distancia", bono: bab !== null && des !== null ? bab + des : null, grupo: "Combate", tomar: false });
  out.push({ que: "ini", nombre: "Iniciativa", bono: num(co.ini), grupo: "Combate", tomar: false });
  out.push({ que: "bmc", nombre: "Maniobra de combate (BMC)", bono: num(co.bmc), grupo: "Combate", tomar: false });
  return [...out, ...SIN_FICHA];
}

/** Lo que se puede tirar sin ficha (el máster por un PNJ): un d20. Las fórmulas van aparte (ElegirTirada). */
export const SIN_FICHA: OpcionTirada[] = [{ que: "d20", nombre: "d20 a secas", bono: 0, grupo: "Otras", tomar: false }];

/** Fórmulas de dados: 1-20 dados de estas caras (lo mismo que acepta el servidor). */
export const CARAS = [4, 6, 8, 10, 12, 20, 100, 2, 3];
export const formula = (que: string | null) => {
  const m = /^dados:(\d+)d(\d+)$/.exec(que ?? "");
  return m ? { n: Number(m[1]), caras: Number(m[2]) } : null;
};

export const signo = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** "4 + 1 +3" de una fórmula, sin el total. */
export function cuentaDados(dados: number[], extra: number): string {
  return `${dados.join(" + ")}${extra ? ` ${signo(extra)}` : ""}`;
}

/** ¿Ya se tiró? Con la ficha secreta el jugador recibe la tirada sin el total
    (tirada = null y tirada_oculta), así que «sin tirar» no es solo tirada = null. */
export const yaTirada = (p: { tirada: number | null; tirada_oculta?: boolean }) => p.tirada !== null || !!p.tirada_oculta;

/** "14 +7 +2" (o "toma 10: 10 +7"), sin el total. */
export function cuenta(dado: number, bono: number, extra: number, modo: string): string {
  const partes = [String(dado), signo(bono), ...(extra ? [signo(extra)] : [])];
  return `${modo === "10" ? "toma 10: " : modo === "20" ? "toma 20: " : ""}${partes.join(" ")}`;
}

/** Resultado que sugiere la CD (el máster puede cambiarlo). En salvaciones, el 20 natural siempre pasa y el 1 siempre falla. */
export function sugerir(total: number | null, cd: number | null, que: string | null, dado: number | null, modo: string): "exito" | "fallo" | null {
  if (total === null || cd === null) return null;
  if (que?.startsWith("salv:") && modo === "d20") {
    if (dado === 20) return "exito";
    if (dado === 1) return "fallo";
  }
  return total >= cd ? "exito" : "fallo";
}
