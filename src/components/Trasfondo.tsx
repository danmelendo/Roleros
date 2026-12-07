import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { nubeConfigurada } from "../lib/supabase";
import type { ImagenNueva } from "../lib/api";
import { reducirImagen } from "./Imagenes";
import { TextoDiscord } from "./TextoDiscord";

/* Texto con formato (negrita, cursiva, títulos, listas…) y, además, imágenes:
   el trasfondo de la ficha. Una imagen es una línea sola `![pie](imagen:12)`
   (subida desde el biombo, en fichas_imagenes) o `![pie](https://…)`. Con la
   ficha secreta, el servidor solo da las imágenes del trasfondo revelado. En la
   crónica no: allí las imágenes de los jugadores pasan por el máster. */

const RE_IMAGEN = /^!\[([^\]]*)\]\((?:imagen:(\d+)|(https:\/\/[^\s)]+))\)$/;

type Parte = { texto: string } | { pie: string; id: number | null; url: string | null };

/** El texto en trozos: lo escrito, y cada imagen aparte. */
function partir(texto: string): Parte[] {
  const partes: Parte[] = [];
  let suelto: string[] = [];
  const cerrar = () => {
    const t = suelto.join("\n").trim();
    if (t) partes.push({ texto: t });
    suelto = [];
  };
  for (const linea of texto.split("\n")) {
    const m = RE_IMAGEN.exec(linea.trim());
    if (!m) { suelto.push(linea); continue; }
    cerrar();
    partes.push({ pie: m[1].trim(), id: m[2] ? Number(m[2]) : null, url: m[3] ?? null });
  }
  cerrar();
  return partes;
}

function Imagen({ pie, id, url, cargar, espacio }: { pie: string; id: number | null; url: string | null; cargar: (id: number) => Promise<string | null>; espacio: string }) {
  const subida = useQuery({ queryKey: [espacio, id], queryFn: () => cargar(id!), enabled: nubeConfigurada && id !== null, staleTime: 30 * 60_000 });
  const src = url ?? subida.data;
  return (
    <figure className="trasfondo-imagen">
      {src ? <img src={src} alt={pie} loading="lazy" referrerPolicy="no-referrer" />
        : <span className="trasfondo-sin">{subida.isLoading ? "Cargando la imagen…" : "Imagen no disponible"}</span>}
      {pie && <figcaption>{pie}</figcaption>}
    </figure>
  );
}

/** capitular: la primera letra grande (si empieza por texto). espacio: de qué tabla son
    los ids (`imagen:12` de una ficha no es la 12 de un informe); va en la caché. */
export function TextoConImagenes({ texto, cargar, capitular, espacio = "imagen-ficha" }: {
  texto: string; cargar: (id: number) => Promise<string | null>; capitular?: boolean; espacio?: string;
}) {
  const partes = partir(texto);
  return (
    <div className="trasfondo">
      {partes.map((p, i) => "texto" in p
        ? <TextoDiscord key={i} texto={p.texto} className={capitular && i === 0 ? "prosa" : undefined} />
        : <Imagen key={i} {...p} cargar={cargar} espacio={espacio} />)}
    </div>
  );
}

/** El 🖼 de la barra de formato: reduce la foto, la sube y mete su línea donde está el cursor. */
export function BotonImagen({ subir, meter }: { subir: (im: ImagenNueva) => Promise<number>; meter: (linea: string) => void }) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const elegir = async (f: File) => {
    setSubiendo(true);
    setError(null);
    try {
      const id = await subir(await reducirImagen(f));
      meter(`![](imagen:${id})`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSubiendo(false);
    }
  };
  // El error también en texto: en el móvil no hay título al pasar el ratón.
  return (
    <>
    <label className={`md-boton md-imagen ${subiendo ? "ocupado" : ""}`} title={error ?? "Añadir una imagen (entre los corchetes puedes poner un pie)"} aria-label="Añadir una imagen"
      onMouseDown={(e) => e.preventDefault()}>
      {subiendo ? "…" : error ? "⚠" : "🖼"}
      <input type="file" accept="image/*" hidden disabled={subiendo} onChange={(e) => { const f = e.target.files?.[0]; if (f) elegir(f); e.target.value = ""; }} />
    </label>
    {error && <span className="md-error" role="alert">{error}</span>}
    </>
  );
}
