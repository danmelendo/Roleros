import { useLayoutEffect, useRef, useState } from "react";

/* Un texto largo (la descripción de una dote, un rasgo, un conjuro…) entero,
   pero plegado a unas líneas con «Leer más» para desplegarlo. Solo sale el
   botón si de verdad no cabe; nunca se corta el texto con «…» a mano. */
export function TextoPlegable({ texto, className = "", lineas = 4 }: { texto: string; className?: string; lineas?: number }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [sobra, setSobra] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || abierto) return;
    const medir = () => setSobra(el.scrollHeight > el.clientHeight + 2);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [texto, abierto, lineas]);

  return (
    <>
      <p ref={ref} className={`${className} ${abierto ? "" : "plegado"}`} style={abierto ? undefined : { WebkitLineClamp: lineas }}>
        {texto}
      </p>
      {(sobra || abierto) && (
        <button type="button" className="leer-mas" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
          {abierto ? "Leer menos" : "Leer más"}
        </button>
      )}
    </>
  );
}
