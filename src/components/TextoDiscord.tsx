import { useRef, useState, type ReactNode } from "react";
import { bloques, enLinea, type Linea, type Trozo } from "../lib/discordmd";

/* El texto de la crónica con el formato de Discord (ver lib/discordmd.ts):
   lo que se escribe aquí sale igual en Discord y al revés. Sin innerHTML:
   todo son nodos de React, así que nada de lo que se escriba se ejecuta. */

function Spoiler({ children }: { children: ReactNode }) {
  const [visto, setVisto] = useState(false);
  return (
    <span
      className={`md-spoiler ${visto ? "visto" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={visto ? undefined : "Spoiler: toca para verlo"}
      onClick={(e) => { e.stopPropagation(); setVisto(true); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setVisto(true); }}
    >
      {children}
    </span>
  );
}

function Trozos({ ts }: { ts: Trozo[] }) {
  return (
    <>
      {ts.map((t, i) => {
        switch (t.tipo) {
          case "texto": return <span key={i}>{t.texto}</span>;
          case "negrita": return <strong key={i}><Trozos ts={t.dentro} /></strong>;
          case "cursiva": return <em key={i}><Trozos ts={t.dentro} /></em>;
          case "subrayado": return <u key={i}><Trozos ts={t.dentro} /></u>;
          case "tachado": return <s key={i}><Trozos ts={t.dentro} /></s>;
          case "spoiler": return <Spoiler key={i}><Trozos ts={t.dentro} /></Spoiler>;
          case "codigo": return <code key={i} className="md-codigo">{t.texto}</code>;
          case "enlace": return <a key={i} href={t.url} target="_blank" rel="noopener noreferrer nofollow"><Trozos ts={t.dentro} /></a>;
        }
      })}
    </>
  );
}

const Texto = ({ texto }: { texto: string }) => <Trozos ts={enLinea(texto)} />;

function Bloques({ bs }: { bs: Linea[] }) {
  return (
    <>
      {bs.map((b, i) => {
        switch (b.tipo) {
          case "parrafo": return <p key={i} className="md-parrafo"><Texto texto={b.texto} /></p>;
          case "titulo": {
            const H = (`h${b.nivel + 2}` as "h3" | "h4" | "h5");
            return <H key={i} className={`md-titulo md-t${b.nivel}`}><Texto texto={b.texto} /></H>;
          }
          case "pequeno": return <p key={i} className="md-pequeno"><Texto texto={b.texto} /></p>;
          case "cita": return <blockquote key={i} className="md-cita"><Bloques bs={b.lineas} /></blockquote>;
          case "codigo": return <pre key={i} className="md-bloque-codigo"><code>{b.texto}</code></pre>;
          case "lista":
            return b.numerada ? (
              <ol key={i} className="md-lista" start={b.inicio}>{b.items.map((x, k) => <li key={k}><Texto texto={x} /></li>)}</ol>
            ) : (
              <ul key={i} className="md-lista">{b.items.map((x, k) => <li key={k}><Texto texto={x} /></li>)}</ul>
            );
        }
      })}
    </>
  );
}

/** Pinta un texto con el formato de Discord. */
export function TextoDiscord({ texto, className }: { texto: string; className?: string }) {
  return (
    <div className={`texto-md ${className ?? ""}`}>
      <Bloques bs={bloques(texto)} />
    </div>
  );
}

/* --------------------------------------------------------- al escribir -- */

type Marca = { titulo: string; icono: ReactNode; envolver?: string; linea?: string };
const MARCAS: Marca[] = [
  { titulo: "Negrita", icono: <b>N</b>, envolver: "**" },
  { titulo: "Cursiva", icono: <i>K</i>, envolver: "*" },
  { titulo: "Subrayado", icono: <u>S</u>, envolver: "__" },
  { titulo: "Tachado", icono: <s>T</s>, envolver: "~~" },
  { titulo: "Spoiler (oculto hasta que se toca)", icono: <span className="md-icono-spoiler">▮▮</span>, envolver: "||" },
  { titulo: "Cita", icono: "❝", linea: "> " },
  { titulo: "Lista", icono: "•", linea: "- " },
];

/** Un textarea con la barra de formato de Discord y la vista previa.
    `extra`: más botones en la barra (reciben cómo meter una línea donde está el cursor);
    `vista`: otra vista previa (el trasfondo, con sus imágenes). */
export function CampoTexto({
  valor, cambiar, placeholder, rows = 3, maxLength = 4000, etiqueta, extra, vista,
}: {
  valor: string; cambiar: (v: string) => void; placeholder?: string; rows?: number; maxLength?: number; etiqueta?: string;
  extra?: (meterLinea: (linea: string) => void) => ReactNode; vista?: (texto: string) => ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [previa, setPrevia] = useState(false);

  // Una línea entera donde está el cursor (o al final, si no hay cursor).
  const meterLinea = (linea: string) => {
    const pos = ref.current ? ref.current.selectionStart : valor.length;
    const antes = valor.slice(0, pos);
    const despues = valor.slice(pos);
    const salto = "\n";
    const nuevo = antes + (antes && !antes.endsWith(salto) ? salto : "") + linea + (despues.startsWith(salto) ? "" : salto) + despues;
    if (nuevo.length <= maxLength) cambiar(nuevo);
  };

  const aplicar = (m: Marca) => {
    const el = ref.current;
    if (!el) return;
    let ini = el.selectionStart;
    let fin = el.selectionEnd;
    let nuevo: string;
    let selIni: number;
    let selFin: number;
    if (m.envolver) {
      const e = m.envolver;
      const antes = valor.slice(0, ini);
      const despues = valor.slice(fin);
      // Ya estaba envuelto: se quita.
      if (antes.endsWith(e) && despues.startsWith(e) && !(e === "*" && antes.endsWith("**") && despues.startsWith("**"))) {
        nuevo = antes.slice(0, -e.length) + valor.slice(ini, fin) + despues.slice(e.length);
        selIni = ini - e.length;
        selFin = fin - e.length;
      } else {
        // Los espacios de los bordes se quedan fuera (Discord no da formato a «** hola **»).
        while (ini < fin && /\s/.test(valor[ini])) ini++;
        while (fin > ini && /\s/.test(valor[fin - 1])) fin--;
        nuevo = valor.slice(0, ini) + e + valor.slice(ini, fin) + e + valor.slice(fin);
        selIni = ini + e.length;
        selFin = fin + e.length;
      }
    } else {
      // Por líneas: se pone (o se quita) al principio de cada línea tocada.
      const p = m.linea!;
      const desde = valor.lastIndexOf("\n", ini - 1) + 1;
      const hastaN = valor.indexOf("\n", fin);
      const hasta = hastaN === -1 ? valor.length : hastaN;
      const lineas = valor.slice(desde, hasta).split("\n");
      const quitar = lineas.every((l) => l.startsWith(p));
      const hechas = lineas.map((l) => (quitar ? l.slice(p.length) : p + l));
      nuevo = valor.slice(0, desde) + hechas.join("\n") + valor.slice(hasta);
      selIni = desde;
      selFin = desde + hechas.join("\n").length;
    }
    if (nuevo.length > maxLength) return;
    cambiar(nuevo);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(selIni, selFin);
    });
  };

  return (
    <div className="campo-md">
      <div className="md-barra" role="toolbar" aria-label="Formato del texto">
        {MARCAS.map((m) => (
          <button
            key={m.titulo}
            type="button"
            className="md-boton"
            title={m.titulo}
            aria-label={m.titulo}
            // Que tocar el botón no le quite el foco (ni la selección) al texto.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => aplicar(m)}
            disabled={previa}
          >
            {m.icono}
          </button>
        ))}
        {extra?.(meterLinea)}
        <button type="button" className={`md-boton md-previa ${previa ? "activo" : ""}`} aria-pressed={previa} onClick={() => setPrevia((v) => !v)} disabled={!valor.trim()}>
          {previa ? "Editar" : "Vista previa"}
        </button>
      </div>
      {previa && valor.trim() ? (
        vista ? <div className="md-vista-previa pub-texto">{vista(valor)}</div> : <TextoDiscord texto={valor} className="md-vista-previa pub-texto" />
      ) : (
        <textarea
          ref={ref}
          className="campo"
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={etiqueta}
          value={valor}
          onChange={(e) => cambiar(e.target.value)}
        />
      )}
    </div>
  );
}
