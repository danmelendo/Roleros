/* El formato de Discord (su markdown), el mismo en la app: lo que se escribe aquí
   se ve igual allí, y lo que llega de allí se ve igual aquí.

   En línea: **negrita**, *cursiva* o _cursiva_, __subrayado__, ~~tachado~~,
   ||spoiler||, `código`, [texto](https://…) y enlaces sueltos; \* escapa.
   Por líneas: # / ## / ### títulos, -# letra pequeña, > cita, >>> cita hasta
   el final, - o * listas, 1. listas numeradas y ``` bloques de código ```. */

export type Linea =
  | { tipo: "parrafo"; texto: string }
  | { tipo: "titulo"; nivel: 1 | 2 | 3; texto: string }
  | { tipo: "pequeno"; texto: string }
  | { tipo: "cita"; lineas: Linea[] }
  | { tipo: "lista"; numerada: boolean; inicio: number; items: string[] }
  | { tipo: "codigo"; texto: string };

/** Parte el texto en bloques (párrafos, títulos, citas, listas, código). */
export function bloques(texto: string): Linea[] {
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  const out: Linea[] = [];
  let i = 0;
  const parrafo = (t: string) => {
    const ult = out[out.length - 1];
    if (ult?.tipo === "parrafo") ult.texto += "\n" + t;
    else out.push({ tipo: "parrafo", texto: t });
  };
  while (i < lineas.length) {
    const l = lineas[i];
    // ``` bloque de código (la primera palabra tras ``` es el lenguaje: se ignora).
    const f = /^\s*```(\w*)(.*)$/.exec(l);
    if (f) {
      const resto = f[2];
      const cierre = resto.indexOf("```");
      if (cierre >= 0) { // ```todo en una línea```
        out.push({ tipo: "codigo", texto: (f[1] + resto.slice(0, cierre)).trim() });
        i++;
        continue;
      }
      const dentro: string[] = resto.trim() ? [resto] : [];
      let j = i + 1;
      while (j < lineas.length && !lineas[j].includes("```")) dentro.push(lineas[j++]);
      if (j < lineas.length) {
        const ultima = lineas[j].slice(0, lineas[j].indexOf("```"));
        if (ultima.trim()) dentro.push(ultima);
        out.push({ tipo: "codigo", texto: dentro.join("\n") });
        i = j + 1;
        continue;
      }
      // Sin cierre: no es código.
    }
    if (/^>>> /.test(l) || l === ">>>") {
      out.push({ tipo: "cita", lineas: bloques([l.slice(4), ...lineas.slice(i + 1)].join("\n")) });
      break;
    }
    if (/^> /.test(l) || l === ">") {
      const dentro: string[] = [];
      while (i < lineas.length && (/^> /.test(lineas[i]) || lineas[i] === ">")) dentro.push(lineas[i++].slice(2));
      out.push({ tipo: "cita", lineas: bloques(dentro.join("\n")) });
      continue;
    }
    const t = /^(#{1,3}) (.+)$/.exec(l);
    if (t) { out.push({ tipo: "titulo", nivel: t[1].length as 1 | 2 | 3, texto: t[2] }); i++; continue; }
    const p = /^-# (.+)$/.exec(l);
    if (p) { out.push({ tipo: "pequeno", texto: p[1] }); i++; continue; }
    const v = /^\s*[-*] (.*)$/.exec(l);
    const n = /^\s*(\d{1,9})\. (.*)$/.exec(l);
    if (v || n) {
      const numerada = !v;
      const items: string[] = [];
      while (i < lineas.length) {
        const m = numerada ? /^\s*\d{1,9}\. (.*)$/.exec(lineas[i]) : /^\s*[-*] (.*)$/.exec(lineas[i]);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      out.push({ tipo: "lista", numerada, inicio: n ? Number(n[1]) : 1, items });
      continue;
    }
    parrafo(l);
    i++;
  }
  // Las líneas en blanco al principio y al final de un párrafo no cuentan.
  return out
    .map((b) => (b.tipo === "parrafo" ? { ...b, texto: b.texto.replace(/^\n+|\n+$/g, "") } : b))
    .filter((b) => b.tipo !== "parrafo" || b.texto !== "");
}

export type Trozo =
  | { tipo: "texto"; texto: string }
  | { tipo: "negrita" | "cursiva" | "subrayado" | "tachado" | "spoiler"; dentro: Trozo[] }
  | { tipo: "codigo"; texto: string }
  | { tipo: "enlace"; url: string; dentro: Trozo[] };

// Por orden de preferencia cuando dos empiezan en el mismo sitio.
const EN_LINEA = new RegExp(
  [
    /\\([\\*_~`|>#\-[\]()<:])/.source, // 1: escapado
    /(`+)([^`][\s\S]*?)\2(?!`)/.source, // 2-3: código
    /\|\|([\s\S]+?)\|\|/.source, // 4: spoiler
    /\*\*\*(?!\s)([\s\S]+?)\*\*\*/.source, // 5: negrita y cursiva
    /\*\*(?!\s)([\s\S]+?)\*\*/.source, // 6: negrita
    /__([\s\S]+?)__(?!_)/.source, // 7: subrayado
    /\*(?![\s*])([^*\n]+?)\*/.source, // 8: cursiva
    /\b_(?![\s_])([^_\n]+?)_\b/.source, // 9: cursiva
    /~~([\s\S]+?)~~/.source, // 10: tachado
    /\[([^\]\n]+)\]\(<?(https?:\/\/[^)\s>]+)>?\)/.source, // 11-12: [texto](url)
    /<(https?:\/\/[^>\s]+)>/.source, // 13: <url>
    /(https?:\/\/[^\s<]+[^\s<.,;:!?"')\]])/.source, // 14: url suelta
    /<a?:(\w+):\d+>/.source, // 15: emoji propio de Discord
  ].join("|"),
  "g",
);

/** Parte una línea en trozos con formato. */
export function enLinea(texto: string): Trozo[] {
  const out: Trozo[] = [];
  const re = new RegExp(EN_LINEA.source, "g");
  let desde = 0;
  let m: RegExpExecArray | null;
  const suelto = (t: string) => {
    if (!t) return;
    const ult = out[out.length - 1];
    if (ult?.tipo === "texto") ult.texto += t;
    else out.push({ tipo: "texto", texto: t });
  };
  while ((m = re.exec(texto))) {
    suelto(texto.slice(desde, m.index));
    desde = m.index + m[0].length;
    if (m[1] !== undefined) suelto(m[1]);
    else if (m[3] !== undefined) out.push({ tipo: "codigo", texto: /^ .*\S.* $/.test(m[3]) ? m[3].slice(1, -1) : m[3] });
    else if (m[4] !== undefined) out.push({ tipo: "spoiler", dentro: enLinea(m[4]) });
    else if (m[5] !== undefined) out.push({ tipo: "negrita", dentro: [{ tipo: "cursiva", dentro: enLinea(m[5]) }] });
    else if (m[6] !== undefined) out.push({ tipo: "negrita", dentro: enLinea(m[6]) });
    else if (m[7] !== undefined) out.push({ tipo: "subrayado", dentro: enLinea(m[7]) });
    else if (m[8] !== undefined) out.push({ tipo: "cursiva", dentro: enLinea(m[8]) });
    else if (m[9] !== undefined) out.push({ tipo: "cursiva", dentro: enLinea(m[9]) });
    else if (m[10] !== undefined) out.push({ tipo: "tachado", dentro: enLinea(m[10]) });
    else if (m[11] !== undefined) out.push({ tipo: "enlace", url: m[12], dentro: enLinea(m[11]) });
    else if (m[13] !== undefined) out.push({ tipo: "enlace", url: m[13], dentro: [{ tipo: "texto", texto: m[13] }] });
    else if (m[14] !== undefined) out.push({ tipo: "enlace", url: m[14], dentro: [{ tipo: "texto", texto: m[14] }] });
    else if (m[15] !== undefined) suelto(`:${m[15]}:`);
  }
  suelto(texto.slice(desde));
  return out;
}

const plano = (ts: Trozo[]): string =>
  ts.map((t) => (t.tipo === "texto" || t.tipo === "codigo" ? t.texto : t.tipo === "spoiler" ? "▒▒▒" : plano(t.dentro))).join("");

/** El texto sin marcas (para resúmenes y avisos). Lo del spoiler no se cuenta. */
export function sinFormato(texto: string): string {
  const uno = (b: Linea): string =>
    b.tipo === "codigo" ? b.texto
    : b.tipo === "cita" ? b.lineas.map(uno).join(" ")
    : b.tipo === "lista" ? b.items.map((x) => plano(enLinea(x))).join(", ")
    : plano(enLinea(b.texto));
  return bloques(texto).map(uno).join(" ").replace(/\s+/g, " ").trim();
}
