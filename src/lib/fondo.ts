import { useEffect, useSyncExternalStore } from "react";
import type { Canal } from "./api";

/* Fondo pedido por la pantalla que se está viendo: la crónica pide el de su
   canal, si lo tiene. Sin petición, Fondo.tsx pone el general. */
export type FondoPedido = { canal: number; v: string };

let pedido: FondoPedido | null = null;
const oyentes = new Set<() => void>();

function poner(p: FondoPedido | null) {
  if (p?.canal === pedido?.canal && p?.v === pedido?.v) return;
  pedido = p;
  oyentes.forEach((f) => f());
}

export function useFondoPedido(): FondoPedido | null {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => { oyentes.delete(f); };
    },
    () => pedido,
  );
}

/** Mientras la pantalla esté montada, el fondo es el de este canal (si tiene). */
export function usePedirFondo(canal: Canal | null | undefined) {
  const id = canal?.id;
  const v = canal?.fondo_v ?? null;
  useEffect(() => {
    poner(id !== undefined && v ? { canal: id, v } : null);
    return () => poner(null);
  }, [id, v]);
}
