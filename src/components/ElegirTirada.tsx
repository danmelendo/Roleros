import { CARAS, formula, signo, type Modo, type OpcionTirada } from "../lib/tiradas";

export type Eleccion = { que: string; modo: Modo; extra: string };
export const sinTirada: Eleccion = { que: "", modo: "d20", extra: "" };
export const extraNum = (e: Eleccion) => {
  const n = Number(e.extra.replace("−", "-").replace(",", "."));
  return Number.isFinite(n) ? Math.max(-50, Math.min(50, Math.round(n))) : 0;
};

/** Qué se tira (con el bonificador de la ficha) o una fórmula de dados (2d6…),
    tomar 10/20 y los modificadores de la situación. Solo elige: tira el servidor. */
export function ElegirTirada({ opciones, valor, cambiar, obligatoria, solo, nota = "los dados los tira la app al publicar" }: {
  opciones: OpcionTirada[];
  valor: Eleccion;
  cambiar: (e: Eleccion) => void;
  obligatoria?: boolean;
  solo?: string; // solo esta habilidad y sus copias ("artesania")
  nota?: string; // quién tira y cuándo
}) {
  const lista = solo ? opciones.filter((o) => o.que === `hab:${solo}` || o.que.startsWith(`hab:${solo}-`)) : opciones;
  const grupos = [...new Set(lista.map((o) => o.grupo))];
  const f = solo ? null : formula(valor.que);
  const elegida: OpcionTirada | undefined = f
    ? { que: valor.que, nombre: `${f.n}d${f.caras}`, bono: 0, grupo: "", tomar: false }
    : lista.find((o) => o.que === valor.que);
  const extra = extraNum(valor);
  const ponerFormula = (n: number, caras: number) => cambiar({ ...valor, que: `dados:${n}d${caras}`, modo: "d20" });

  return (
    <div className="elegir-tirada">
      <label className="elegir-que">
        <span className="etiqueta">Tirada</span>
        <select className="campo" value={f ? "dados" : valor.que} onChange={(e) => {
          if (e.target.value === "dados") return ponerFormula(1, 6);
          const o = lista.find((x) => x.que === e.target.value);
          cambiar({ ...valor, que: e.target.value, modo: o?.tomar ? valor.modo : "d20" });
        }}>
          <option value="">{obligatoria ? "Elige qué tiras…" : "Sin tirada"}</option>
          {grupos.map((g) => (
            <optgroup key={g} label={g}>
              {lista.filter((o) => o.grupo === g).map((o) => (
                <option key={o.que} value={o.que} disabled={o.bono === null}>
                  {o.nombre} {o.bono === null ? "(no puedes)" : signo(o.bono)}
                </option>
              ))}
            </optgroup>
          ))}
          {!solo && <option value="dados">Dados: daño u otra fórmula (2d6…)</option>}
        </select>
      </label>
      {f && (
        <>
          <label>
            <span className="etiqueta">Cuántos</span>
            <select className="campo" value={f.n} onChange={(e) => ponerFormula(Number(e.target.value), f.caras)}>
              {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>
            <span className="etiqueta">Caras</span>
            <select className="campo" value={f.caras} onChange={(e) => ponerFormula(f.n, Number(e.target.value))}>
              {CARAS.map((c) => <option key={c} value={c}>d{c}</option>)}
            </select>
          </label>
        </>
      )}
      {elegida && (
        <>
          {elegida.tomar && (
            <label>
              <span className="etiqueta">Cómo</span>
              <select className="campo" value={valor.modo} onChange={(e) => cambiar({ ...valor, modo: e.target.value as Modo })}>
                <option value="d20">Tirar el d20</option>
                <option value="10">Tomar 10</option>
                <option value="20">Tomar 20</option>
              </select>
            </label>
          )}
          <label className="elegir-extra">
            <span className="etiqueta">{f ? "Sumar +/−" : "Otros +/−"}</span>
            <input className="campo cifra" inputMode="numeric" placeholder="0" value={valor.extra} onChange={(e) => cambiar({ ...valor, extra: e.target.value.replace(/[^0-9+−-]/g, "") })} />
          </label>
          <p className="formula">
            {f ? `${f.n}d${f.caras}` : `${valor.modo === "d20" ? "d20" : valor.modo} ${signo(elegida.bono ?? 0)}`}{extra ? ` ${signo(extra)}` : ""}
            <span className="nota"> · {valor.modo === "d20" ? nota : `sale ${Number(valor.modo) + (elegida.bono ?? 0) + extra}`}</span>
          </p>
        </>
      )}
    </div>
  );
}
