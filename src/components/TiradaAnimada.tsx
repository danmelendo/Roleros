import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { tirarPeticion, type Publicacion, type ResultadoTirada } from "../lib/api";
import { formula, signo, sugerir } from "../lib/tiradas";
import { sinFormato } from "../lib/discordmd";

/* La tirada, a lo grande: la pantalla se oscurece, aparece el d20 y el jugador
   lo toca. El dado rueda (los números pasan cada vez más despacio), se para en
   lo que ha salido y luego se suma: dado + bonificador (+ otros) = total, y
   éxito o fallo si la CD se ve. La tirada la hace el servidor (tirar_peticion);
   la animación solo la enseña, y no se para antes de tener el resultado.
   Con «reducir movimiento» no gira: aparece el número y ya. */

type Fase = "listo" | "rodando" | "parado" | "error";

/* La tirada en curso vive aquí, fuera de la lista: al tirar, el hilo se refresca
   y el botón que la abrió desaparece, pero la animación sigue hasta «Continuar».
   La pinta <CapaTirada />, montada una vez en la pantalla del jugador. */
type EnCurso = { jugadorId: string; p: Publicacion; alTirar: () => unknown } | null;
let enCurso: EnCurso = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());
export function abrirTirada(jugadorId: string, p: Publicacion, alTirar: () => unknown) {
  enCurso = { jugadorId, p, alTirar };
  avisar();
}
export function CapaTirada() {
  const t = useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => enCurso);
  if (!t) return null;
  return (
    <TiradaAnimada
      key={t.p.id}
      jugadorId={t.jugadorId}
      p={t.p}
      alCerrar={(tirada) => {
        enCurso = null;
        avisar();
        if (tirada) t.alTirar();
      }}
    />
  );
}

const MIN_RODAR = 1500; // ms: lo que dura como poco el giro
const sinMovimiento = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const vibrar = (patron: number | number[]) => { try { navigator.vibrate?.(patron); } catch { /* sin vibración */ } };
const azar = (caras: number) => 1 + Math.floor(Math.random() * caras);

/** Un d20 visto de frente: el hexágono, la cara central y las aristas. */
function D20({ numero, clase }: { numero: number | string; clase?: string }) {
  return (
    <svg className={`d20 ${clase ?? ""}`} viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id="d20-cara" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b2a5c" />
          <stop offset="1" stopColor="#1d1430" />
        </linearGradient>
        <linearGradient id="d20-centro" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a4388" />
          <stop offset="1" stopColor="#2e2050" />
        </linearGradient>
      </defs>
      <polygon className="d20-casco" points="100,6 182,53 182,147 100,194 18,147 18,53" fill="url(#d20-cara)" />
      <g className="d20-aristas">
        <polyline points="100,6 100,38" />
        <polyline points="18,53 100,38 182,53" />
        <polyline points="182,53 160,140 182,147" />
        <polyline points="160,140 100,194 40,140" />
        <polyline points="18,147 40,140 18,53" />
      </g>
      <polygon className="d20-centro" points="100,38 160,140 40,140" fill="url(#d20-centro)" />
      <text className="d20-numero" x="100" y="114" textAnchor="middle" dominantBaseline="middle">{numero}</text>
    </svg>
  );
}

export function TiradaAnimada({ jugadorId, p, alCerrar }: { jugadorId: string; p: Publicacion; alCerrar: (tirada: boolean) => void }) {
  const f = formula(p.que);
  const tomar = p.modo !== "d20" && !f; // tomar 10 o 20: no se tira
  const [fase, setFase] = useState<Fase>("listo");
  const [caras, setCaras] = useState<number[]>(() => (f ? Array.from({ length: Math.min(f.n, 12) }, () => f.caras) : [20]));
  const [r, setR] = useState<ResultadoTirada | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cuenta, setCuenta] = useState(false); // la suma aparece un poco después de pararse
  const vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; }, []);

  // Mientras está abierta no se mueve lo de detrás; Escape cierra si ya no rueda.
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = antes; };
  }, []);

  const tirar = async () => {
    if (fase !== "listo") return;
    setFase("rodando");
    vibrar(15);
    const quieto = sinMovimiento() || tomar;
    const inicio = performance.now();
    // Los números pasan cada vez más despacio hasta que hay resultado y ha pasado el mínimo.
    const llega: { r: ResultadoTirada | null; e: string | null } = { r: null, e: null };
    tirarPeticion(jugadorId, p.id).then((x) => { llega.r = x; }, (e) => { llega.e = e instanceof Error ? e.message : String(e); });
    let paso = 45;
    while (vivo.current) {
      const listo = llega.r || llega.e;
      if (listo && (quieto || performance.now() - inicio >= MIN_RODAR)) break;
      if (!quieto) setCaras((cs) => cs.map(() => (f ? azar(f.caras) : azar(20))));
      await new Promise((ok) => setTimeout(ok, quieto ? 60 : paso));
      paso = Math.min(paso * 1.12, 240);
    }
    if (!vivo.current) return;
    if (llega.e || !llega.r) {
      setError(llega.e ?? "No se pudo tirar");
      setFase("error");
      return;
    }
    const res = llega.r;
    setR(res);
    setCaras(res.dados ?? [res.dado ?? 0]);
    setFase("parado");
    const nat = res.modo === "d20" && !res.dados ? res.dado : null;
    vibrar(nat === 20 ? [30, 40, 30, 40, 80] : nat === 1 ? [120] : 30);
    setTimeout(() => vivo.current && setCuenta(true), quieto ? 0 : 650);
  };

  const nat = r && r.modo === "d20" && !r.dados ? r.dado : null;
  const veredicto = r && r.cd !== null ? sugerir(r.total, r.cd, p.que, r.dado, r.modo) : null;
  const titulo = p.habilidad ?? r?.habilidad ?? "Tirada";

  return createPortal(
    <div className={`tirada-capa fase-${fase} ${nat === 20 ? "nat-20" : ""} ${nat === 1 ? "nat-1" : ""}`} role="dialog" aria-modal="true" aria-label={`Tirada de ${titulo}`}>
      <div className="tirada-escena">
        <p className="tirada-antetitulo">{p.para_nombre ?? "Tu personaje"} tira</p>
        <h2 className="tirada-titulo">{titulo}</h2>
        <p className="tirada-condiciones">
          {p.modo !== "d20" && <span>Tomando {p.modo}</span>}
          {p.extra ? <span>Otros {signo(p.extra)}</span> : null}
          <span>{p.cd !== null ? `CD ${p.cd}` : "CD oculta"}</span>
        </p>
        {p.texto && p.texto !== "Tira." && <p className="tirada-motivo">«{sinFormato(p.texto)}»</p>}

        <button
          type="button"
          className={`tirada-dados ${f ? "varios" : ""}`}
          onClick={tirar}
          disabled={fase !== "listo"}
          aria-label={fase === "listo" ? (tomar ? `Tomar ${p.modo}` : "Tirar el dado") : "Dado"}
        >
          {f ? (
            caras.map((n, i) => (
              <span key={i} className="dado-chico" style={{ animationDelay: `${i * 60}ms` }}>
                {fase === "listo" ? `d${f.caras}` : n}
              </span>
            ))
          ) : (
            <D20 numero={fase === "listo" ? (tomar ? p.modo : 20) : caras[0]} clase={fase === "rodando" && !tomar ? "rueda" : fase === "parado" ? "aterriza" : "flota"} />
          )}
          {nat === 20 && <span className="tirada-estallido" aria-hidden="true" />}
        </button>

        <div className="tirada-pie" aria-live="polite">
          {fase === "listo" && <p className="tirada-invitacion">{tomar ? `Toca el dado para tomar ${p.modo}` : "Toca el dado"}</p>}
          {fase === "rodando" && <p className="tirada-invitacion tenue">…</p>}
          {fase === "error" && (
            <>
              <p className="tirada-error">{error}</p>
              <button className="boton" onClick={() => alCerrar(false)}>Cerrar</button>
            </>
          )}
          {fase === "parado" && r && (
            <>
              {nat === 20 && <p className="tirada-natural oro">¡20 natural!</p>}
              {nat === 1 && <p className="tirada-natural sangre">1 natural</p>}
              <p className={`tirada-suma ${cuenta ? "visible" : ""}`}>
                {r.dados ? (
                  <span className="sumando">{r.dados.join(" + ")}</span>
                ) : (
                  <span className="sumando">🎲 {r.dado}</span>
                )}
                {!r.dados && r.bono !== null && <span className="sumando">{titulo} {signo(r.bono)}</span>}
                {!r.dados && r.oculta && <span className="sumando">{titulo} + ?</span>}
                {r.extra ? <span className="sumando">otros {signo(r.extra)}</span> : null}
                <span className="igual">=</span>
                <b className="tirada-total">{r.total ?? "?"}</b>
              </p>
              {cuenta && r.oculta && <p className="tirada-nota">Tu personaje aún no sabe lo que suma.</p>}
              {cuenta && veredicto && (
                <p className={`tirada-veredicto ${veredicto === "exito" ? "exito" : "fallo"}`}>{veredicto === "exito" ? "Éxito" : "Fallo"}</p>
              )}
              {cuenta && !veredicto && <p className="tirada-nota">El máster lo valorará.</p>}
              {cuenta && <button className="boton tirada-seguir" autoFocus onClick={() => alCerrar(true)}>Continuar</button>}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
