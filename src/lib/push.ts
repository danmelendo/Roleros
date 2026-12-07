import { supabase } from "./supabase";
import { campanaMaster } from "./campana";

/* Notificaciones push. La clave pública VAPID es pública por diseño (la privada
   solo la tiene la Edge Function `push`). En iPhone solo funcionan con la app
   instalada en la pantalla de inicio (iOS 16.4 o más). */
const VAPID_PUBLICA = "BCCtKCgw1hzmMhoOZn65ZXPyINRoKJkNPLvG7G3RZ3Ybb4RTDw9E_vmIfxb-pMveT7a1giENendEDddBKP3C-9Q";

export type EstadoPush = "no-soportado" | "instalar-primero" | "denegado" | "activo" | "inactivo";

const b64aBytes = (b64: string) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalada = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export async function estadoPush(): Promise<EstadoPush> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return esIOS() && !instalada() ? "instalar-primero" : "no-soportado";
  }
  if (Notification.permission === "denied") return "denegado";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "activo" : "inactivo";
}

async function suscripcion(): Promise<PushSubscription> {
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") throw new Error("Sin permiso para avisar en este móvil");
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) ??
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(VAPID_PUBLICA) });
}

const claves = (s: PushSubscription) => {
  const j = s.toJSON();
  return { endpoint: s.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" };
};

/** Avisos para este jugador en este móvil. */
export async function activarPushJugador(jugadorId: string) {
  const k = claves(await suscripcion());
  const { error } = await supabase.rpc("suscribir_push", { p_jugador: jugadorId, p_endpoint: k.endpoint, p_p256dh: k.p256dh, p_auth: k.auth });
  if (error) throw new Error(error.message);
}

/** Avisos del máster en este dispositivo (necesita la sesión del máster).
    Son de la campaña del biombo: cada dispositivo avisa de una; al cambiar de
    campaña, se vuelven a activar para pasarlos a la nueva. */
export async function activarPushMaster() {
  const k = claves(await suscripcion());
  const { error } = await supabase.rpc("suscribir_push_master", { p_campana: campanaMaster(), p_endpoint: k.endpoint, p_p256dh: k.p256dh, p_auth: k.auth });
  if (error) throw new Error(error.message);
}

export async function desactivarPush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await supabase.rpc("desuscribir_push", { p_endpoint: sub.endpoint });
  await sub.unsubscribe();
}
