import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { conocidos, ponerNotaConocido, retratoConocido, type Conocido } from "../lib/api";
import { haceCuanto } from "../lib/formato";
import { nubeConfigurada } from "../lib/supabase";
import { useFoto } from "../components/Retrato";
import { TextoDiscord } from "../components/TextoDiscord";
import { genteVista, marcarGenteVista, novedadGente } from "../lib/gente";

/* Quién es quién (/j/<id>/gente): los PNJ que conoce el grupo, por grupos, con
   su retrato, quién es, dónde los conocisteis y lo que se sabe. Cada jugador
   deja su nota, que ve el resto del grupo (lo privado va al Diario). */

/** El retrato: el suyo, el de su ficha (PNJ con ficha) o su inicial. */
export function CaraConocido({ c, cargar, grande, alTocar }: {
  c: Pick<Conocido, "id" | "nombre" | "retrato" | "jugador_id">; cargar: (id: number) => Promise<string | null>; grande?: boolean; alTocar?: () => void;
}) {
  const propia = useQuery({ queryKey: ["retrato-conocido", c.id], queryFn: () => cargar(c.id), enabled: nubeConfigurada && c.retrato, staleTime: 15 * 60_000 });
  const ficha = useFoto(!c.retrato ? c.jugador_id : null);
  const src = c.retrato ? propia.data : ficha.data;
  const clase = `cara-conocido ${grande ? "grande" : ""}`;
  if (!src) return <span className={`${clase} sin`} aria-hidden="true">{c.nombre.trim().charAt(0).toUpperCase()}</span>;
  return alTocar
    ? <button type="button" className={clase} onClick={alTocar} aria-label={`Ver el retrato de ${c.nombre}`}><img src={src} alt="" /></button>
    : <span className={clase}><img src={src} alt="" /></span>;
}

function Tarjeta({ c, jugadorId, nuevo }: { c: Conocido; jugadorId: string; nuevo: boolean }) {
  const qc = useQueryClient();
  const mia = c.notas.find((n) => n.jugador_id === jugadorId);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [grande, setGrande] = useState(false);
  const guardar = useMutation({
    mutationFn: () => ponerNotaConocido(jugadorId, c.id, texto),
    onSuccess: () => { setEditando(false); qc.invalidateQueries({ queryKey: ["conocidos", jugadorId] }); },
  });
  return (
    <article className={`pagina conocido ${grande ? "abierto" : ""}`}>
      <div className="conocido-cabeza">
        <CaraConocido c={c} cargar={(id) => retratoConocido(jugadorId, id)} grande={grande} alTocar={() => setGrande((g) => !g)} />
        <div className="conocido-quien">
          <h3>{c.nombre}{nuevo && <span className="conocido-nuevo"> ● Nuevo</span>}</h3>
          {c.quien && <p className="conocido-oficio">{c.quien}</p>}
          {c.donde && <p className="jugador-meta">📍 {c.donde}</p>}
          {c.solo && <p className="jugador-meta">🔒 No lo conoce todo el grupo</p>}
        </div>
      </div>
      {c.descripcion && <TextoDiscord texto={c.descripcion} />}
      {(c.notas.length > 0 || editando) && (
        <ul className="conocido-notas">
          {c.notas.filter((n) => !(editando && n.jugador_id === jugadorId)).map((n) => (
            <li key={n.jugador_id}>
              <b style={n.color ? { color: n.color } : undefined}>{n.jugador_id === jugadorId ? "Tú" : n.nombre}:</b> {n.texto}
              <span className="tenue-inline"> · {haceCuanto(n.updated_at)}</span>
            </li>
          ))}
        </ul>
      )}
      {editando ? (
        <form className="tl-form" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
          <textarea className="campo" rows={3} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)}
            placeholder="Lo que piensa tu personaje de él. Lo verá el resto del grupo." />
          {guardar.error && <p className="error">{guardar.error.message}</p>}
          <div className="fila acciones-pie">
            <span className="nota">{mia ? "Vacía, se borra." : ""}</span>
            <div className="fila">
              <button type="button" className="boton chico secundario" onClick={() => setEditando(false)}>Cancelar</button>
              <button className="boton chico" disabled={guardar.isPending || texto.trim() === (mia?.texto ?? "")}>{guardar.isPending ? "Guardando…" : "Guardar"}</button>
            </div>
          </div>
        </form>
      ) : (
        <div className="fila acciones-pie">
          <span />
          <button type="button" className="boton chico secundario" onClick={() => { setTexto(mia?.texto ?? ""); setEditando(true); }}>
            {mia ? "Cambiar tu nota" : "Añadir tu nota"}
          </button>
        </div>
      )}
    </article>
  );
}

export function Gente() {
  const { jugadorId } = useParams({ strict: false }) as { jugadorId: string };
  const datos = useQuery({ queryKey: ["conocidos", jugadorId], queryFn: () => conocidos(jugadorId), enabled: nubeConfigurada, refetchInterval: 120_000 });
  const [q, setQ] = useState("");
  // Lo que había sin ver al entrar (para el «● Nuevo»), y a partir de ahí, visto.
  const [vistoAntes] = useState(() => genteVista(jugadorId));
  useEffect(() => {
    if (!datos.data) return;
    const n = novedadGente(jugadorId, datos.data);
    if (n) marcarGenteVista(jugadorId, n);
  }, [datos.data, jugadorId]);

  const lista = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("es");
    const todos = datos.data ?? [];
    return t ? todos.filter((c) => [c.nombre, c.quien, c.donde, c.grupo, c.descripcion].some((x) => x.toLocaleLowerCase("es").includes(t))) : todos;
  }, [datos.data, q]);

  if (!datos.data) return <p className="tenue-claro">{datos.error?.message ?? "Cargando…"}</p>;
  const grupos = [...new Set(lista.map((c) => c.grupo))];
  const esNuevo = (c: Conocido) => !!vistoAntes && [c.updated_at, ...c.notas.filter((n) => n.jugador_id !== jugadorId).map((n) => n.updated_at)]
    .some((t) => Date.parse(t) > Date.parse(vistoAntes));

  return (
    <div className="gente">
      <section className="pagina">
        <h2>Quién es quién</h2>
        {datos.data.length === 0 ? (
          <p className="nota">Aquí irán los personajes que vaya conociendo el grupo: quién es cada uno, dónde lo conocisteis y lo que pensáis de él.</p>
        ) : (
          <>
            <input className="campo" type="search" placeholder="Buscar por nombre, oficio o lugar…" value={q} onChange={(e) => setQ(e.target.value)} />
            <p className="nota">Las notas las ve todo el grupo. Lo que no quieras contar, al Diario.</p>
          </>
        )}
      </section>
      {grupos.map((g) => (
        <div key={g || "-"} className="gente-grupo">
          {(grupos.length > 1 || g) && <h2 className="reglas-campo-titulo">{g || "Otros"} <small>{lista.filter((c) => c.grupo === g).length}</small></h2>}
          {lista.filter((c) => c.grupo === g).map((c) => <Tarjeta key={c.id} c={c} jugadorId={jugadorId} nuevo={esNuevo(c)} />)}
        </div>
      ))}
      {q && lista.length === 0 && <p className="tenue-claro">Nadie con «{q}».</p>}
    </div>
  );
}
