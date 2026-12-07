/* Roleros · service worker (solo la web; en el APK no se registra).
   También enseña los avisos push (al final).
   Que la app abra sin cobertura. A Supabase NUNCA se le cachea nada:
   verías una ficha vieja después de que el máster revele algo. */
const VERSION = "roleros-v3";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter((n) => n !== VERSION).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navegación: primero la red (versiones nuevas), y sin red la copia guardada.
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        // no-cache: revalida con el servidor. Sin esto la caché HTTP (GitHub Pages
        // manda max-age=600) servía un index.html viejo que apuntaba al JS anterior.
        const red = await fetch(req.url, { cache: "no-cache", credentials: "same-origin" });
        cache.put(req, red.clone());
        return red;
      } catch {
        return (await cache.match(req)) || (await cache.match("index.html")) || Response.error();
      }
    })());
    return;
  }

  // Estáticos: lo guardado al instante y de fondo se trae lo nuevo.
  if (/\.(js|css|woff2?|png|svg|ico|webmanifest)$/i.test(url.pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const guardada = await cache.match(req);
      const traer = fetch(req).then((red) => { if (red.ok) cache.put(req, red.clone()); return red; }).catch(() => null);
      return guardada || (await traer) || Response.error();
    })());
  }
});

/* ---------------------------------------------------------- avisos push --
   Los manda la Edge Function `push`: { titulo, cuerpo, url } (url = ruta #/…). */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { titulo: e.data ? e.data.text() : "Roleros" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Roleros", {
    body: d.cuerpo || "",
    icon: "pwa/icono-192.png",
    badge: "pwa/icono-192.png",
    data: { url: d.url || "" },
    tag: d.url || undefined, // del mismo hilo, uno encima de otro
    renotify: true,
  }));
});

// Al tocar el aviso: la app (si ya está abierta, esa ventana) en la ruta del aviso.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const destino = new URL("./" + (e.notification.data?.url || ""), self.registration.scope).href;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const v of ventanas) {
      if (v.url.startsWith(self.registration.scope)) {
        await v.focus();
        return v.navigate(destino);
      }
    }
    return self.clients.openWindow(destino);
  })());
});
