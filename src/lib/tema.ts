import { campanaBiombo, campanaGuardada } from "./campana";

/* El aspecto de cada campaña, en <html data-tema>: la hoja de estilos cambia
   las variables de color (ver el final de styles.css). Sin tema, el libro
   antiguo; Olvidados, la niebla (oscura y de misterio). */
export type Tema = "libro" | "niebla";

const TEMAS: Record<string, Tema> = { olvidados: "niebla" };
/** Color de la barra del navegador (meta theme-color) en cada tema. */
const BARRA: Record<Tema, string> = { libro: "#0F0D12", niebla: "#0a0910" };

export const temaDe = (campana: string | null | undefined): Tema => (campana && TEMAS[campana]) || "libro";

export function ponerTema(tema: Tema) {
  const html = document.documentElement;
  if (html.dataset.tema === tema) return;
  html.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BARRA[tema]);
}

/** Antes del primer pintado, para que no parpadee: la campaña guardada que
    toca según la ruta. Luego la afina useTema (router.tsx) con la del jugador. */
export function temaInicial() {
  ponerTema(temaDe(location.hash.startsWith("#/master") ? campanaBiombo() : campanaGuardada()));
}
