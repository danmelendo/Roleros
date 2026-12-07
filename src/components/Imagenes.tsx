import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { borrarImagen, imagenJugador, imagenMaster, revisarImagen, type ImagenNueva, type ImagenPub, type Publicacion } from "../lib/api";
import { nubeConfigurada } from "../lib/supabase";

/* Imágenes de la crónica. Las de un jugador esperan al máster: hasta que las
   aprueba solo las ven él y el máster. */

/** Quién mira: el id del jugador, o null en el biombo (el máster ve todas). */
export const VisorImagenes = createContext<string | null>(null);

export const MAX_IMAGENES = 4;
/** El texto de una publicación que solo lleva imágenes (ni la app ni Discord lo enseñan). */
export const SOLO_IMAGEN = "…";
export const AVISO_IMAGENES = "El resto verá las imágenes cuando el máster las apruebe.";

/* Las fotos del móvil pesan megas: se reducen aquí (lado mayor 1600 px, JPEG)
   hasta caber en ~850 KB. El servidor rechaza más de 900 KB. */
export async function reducirImagen(file: File): Promise<ImagenNueva> {
  if (!file.type.startsWith("image/")) throw new Error("Eso no es una imagen");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error("No se pudo abrir la imagen"));
      i.src = url;
    });
    for (const [lado, calidad] of [[1600, 0.85], [1280, 0.8], [1024, 0.75], [800, 0.7]] as const) {
      const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * escala));
      c.height = Math.max(1, Math.round(img.naturalHeight * escala));
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff"; // lo transparente (PNG) sobre blanco: el JPEG no tiene transparencia
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const datos = c.toDataURL("image/jpeg", calidad);
      if (datos.length <= 850_000) return { datos, ancho: c.width, alto: c.height };
    }
    throw new Error("La imagen es demasiado grande");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Botón para añadir imágenes al escribir, con las miniaturas y su ✕. */
export function ElegirImagenes({ valor, cambiar, aviso }: { valor: ImagenNueva[]; cambiar: (v: ImagenNueva[]) => void; aviso?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const caben = MAX_IMAGENES - valor.length;

  const elegir = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    setLeyendo(true);
    try {
      const nuevas: ImagenNueva[] = [];
      for (const f of Array.from(files).slice(0, caben)) nuevas.push(await reducirImagen(f));
      cambiar([...valor, ...nuevas]);
      if (files.length > caben) setError(`Como mucho, ${MAX_IMAGENES} imágenes por publicación.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLeyendo(false);
    }
  };

  return (
    <div className="elegir-imagenes">
      {valor.length > 0 && (
        <div className="miniaturas">
          {valor.map((im, i) => (
            <span key={i} className="miniatura">
              <img src={im.datos} alt={`Imagen ${i + 1}`} />
              <button type="button" className="miniatura-quitar" aria-label="Quitar la imagen" onClick={() => cambiar(valor.filter((_, k) => k !== i))}>✕</button>
            </span>
          ))}
        </div>
      )}
      {caben > 0 && (
        <button type="button" className="boton-imagen" disabled={leyendo} onClick={() => input.current?.click()}>
          {leyendo ? "Preparando…" : valor.length ? "📷 Otra imagen" : "📷 Añadir imagen"}
        </button>
      )}
      {valor.length > 0 && aviso && <p className="nota-imagen">{aviso}</p>}
      {error && <p className="error">{error}</p>}
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const fs = e.target.files;
          elegir(fs).finally(() => { e.target.value = ""; });
        }}
      />
    </div>
  );
}

/** La imagen a pantalla completa; tocar (o Escape) cierra. */
function Ampliada({ src, cerrar }: { src: string; cerrar: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [cerrar]);
  return (
    <div className="imagen-ampliada" role="dialog" aria-label="Imagen ampliada" onClick={cerrar}>
      <img src={src} alt="" />
      <button type="button" className="imagen-cerrar" aria-label="Cerrar">✕</button>
    </div>
  );
}

export function UnaImagen({ im }: { im: ImagenPub }) {
  const visor = useContext(VisorImagenes);
  const qc = useQueryClient();
  const [grande, setGrande] = useState(false);
  const datos = useQuery({
    queryKey: ["imagen", im.id, visor ?? "master", im.estado],
    queryFn: () => (visor ? imagenJugador(visor, im.id) : imagenMaster(im.id)),
    enabled: nubeConfigurada,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
  });
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["hilo-master"] });
    qc.invalidateQueries({ queryKey: ["cronica-master"] });
    qc.invalidateQueries({ queryKey: ["pendientes-cronica"] });
    qc.invalidateQueries({ queryKey: ["imagenes-por-aprobar"] });
  };
  const revisar = useMutation({ mutationFn: (e: "aprobada" | "rechazada") => revisarImagen(im.id, e), onSuccess: refrescar });
  const borrar = useMutation({ mutationFn: () => borrarImagen(im.id), onSuccess: refrescar });
  const proporcion = im.ancho && im.alto ? `${im.ancho} / ${im.alto}` : "4 / 3";

  return (
    <figure className={`imagen-pub imagen-${im.estado}`}>
      <button type="button" className="imagen-marco" style={{ aspectRatio: proporcion }} onClick={() => datos.data && setGrande(true)} aria-label="Ver la imagen en grande">
        {datos.data ? <img src={datos.data} alt="" loading="lazy" /> : <span className="imagen-cargando">{datos.isLoading ? "Cargando…" : "📷"}</span>}
      </button>
      {im.estado === "pendiente" && <figcaption className="sello espera">{visor ? "Espera la aprobación del máster" : "Por aprobar"}</figcaption>}
      {im.estado === "rechazada" && <figcaption className="sello rechazada">{visor ? "El máster no la ha aprobado" : "Rechazada"}</figcaption>}
      {!visor && (
        <div className="imagen-botones">
          {im.estado !== "aprobada" && <button type="button" className="boton chico" disabled={revisar.isPending} onClick={() => revisar.mutate("aprobada")}>Aprobar</button>}
          {im.estado === "pendiente" && <button type="button" className="boton chico secundario" disabled={revisar.isPending} onClick={() => revisar.mutate("rechazada")}>Rechazar</button>}
          {im.estado === "aprobada" && im.jugador_id && <button type="button" className="boton chico secundario" disabled={revisar.isPending} onClick={() => revisar.mutate("rechazada")}>Retirar</button>}
          {(im.estado === "rechazada" || !im.jugador_id) && (
            <button type="button" className="boton chico secundario" disabled={borrar.isPending} onClick={() => confirm("¿Borrar la imagen?") && borrar.mutate()}>Borrar</button>
          )}
        </div>
      )}
      {(revisar.error ?? borrar.error) && <p className="error">{(revisar.error ?? borrar.error)!.message}</p>}
      {grande && datos.data && <Ampliada src={datos.data} cerrar={() => setGrande(false)} />}
    </figure>
  );
}

/** Las imágenes de una publicación (las que ve quien mira) y, si hay, cuántas esperan al máster. */
export function ImagenesPub({ p }: { p: Publicacion }) {
  const ims = p.imagenes ?? [];
  const enEspera = p.imagenes_en_espera ?? 0;
  if (!ims.length && !enEspera) return null;
  return (
    <div className="imagenes-pub">
      {ims.map((im) => <UnaImagen key={im.id} im={im} />)}
      {enEspera > 0 && (
        <p className="nota-imagen">📷 {enEspera === 1 ? "Una imagen espera" : `${enEspera} imágenes esperan`} la aprobación del máster.</p>
      )}
    </div>
  );
}
