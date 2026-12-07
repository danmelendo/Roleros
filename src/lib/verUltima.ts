import { useEffect, useRef } from "react";

/* Al abrir un hilo, se ve desde la última respuesta (y debajo, lo de contestar):
   así no hay que bajar cada vez hasta el final. Solo una vez por hilo, no en cada
   refresco. Las imágenes de más arriba cargan después y empujan: se repite una
   vez al poco, salvo que quien lee ya se haya movido.
   `destino`: otro sitio donde caer (lo primero que no has visto), o "arriba"
   para quedarse al principio (un hilo nuevo para ti, o el resumen). */
export function useVerUltima(hilo: string | number, listo: boolean, destino?: () => HTMLElement | "arriba" | null | undefined) {
  const caja = useRef<HTMLDivElement>(null);
  const hecho = useRef<string | number | null>(null);
  useEffect(() => {
    if (!listo || hecho.current === hilo) return;
    hecho.current = hilo;
    const elegido = destino?.();
    if (elegido === "arriba") return;
    const ultima = () => (destino?.() as HTMLElement | null | undefined) ?? (caja.current?.lastElementChild as HTMLElement | null | undefined);
    if (!ultima()) return; // sin respuestas: el hilo cabe desde arriba
    let movido = false;
    const mueve = () => { movido = true; };
    const eventos = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    const ir = () => ultima()?.scrollIntoView({ block: "start" });
    requestAnimationFrame(ir);
    eventos.forEach((e) => window.addEventListener(e, mueve, { once: true, passive: true }));
    const otra = setTimeout(() => { if (!movido) ir(); }, 800);
    return () => {
      clearTimeout(otra);
      eventos.forEach((e) => window.removeEventListener(e, mueve));
    };
  }, [hilo, listo]);
  return caja;
}
