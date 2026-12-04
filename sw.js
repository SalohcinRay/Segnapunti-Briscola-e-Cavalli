const CACHE_NAME = "segnapunti-cache-v1.6.3-fast";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./cards.js",
  "./app.js",
  "./manifest.json",
  "./icon.png"
];

const OPTIONAL_ASSETS = [
  "./img/dorso.png",
  "./img/cavallo_coppe.png",
  "./img/cavallo_denari.png",
  "./img/cavallo_spade.png",
  "./img/cavallo_bastoni.png",
  "./img/ventaglio_briscola.png",
  "./img/cavallo_galoppo.png",
  "./fonts/Arimo-Regular.woff2",
  "./fonts/Tinos-Regular.woff2",
  "./fonts/Montserrat-Regular.woff2",
  "./fonts/Spectral-SemiBold.woff2",
  "./fonts/Cousine-Regular.woff2"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        [...CORE_ASSETS, ...OPTIONAL_ASSETS].map((url) =>
          fetch(url, { cache: "reload" }).then((res) => {
            if (res.ok) return cache.put(url, res);
          })
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (
    url.hostname.includes("google.com") ||
    url.hostname.includes("googleusercontent.com")
  ) {
    return;
  }

  // Immagini e font: carica ISTANTANEAMENTE dalla memoria del telefono (Cache-First)
  const isStaticMedia = /\.(png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(url.pathname);
  if (isStaticMedia) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((networkResp) => {
          if (networkResp && networkResp.status === 200 && url.origin === self.location.origin) {
            const clone = networkResp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return networkResp;
        });
      })
    );
    return;
  }

  // HTML, JS, CSS: controlla aggiornamenti ma senza bloccare se la rete è lenta
  event.respondWith(
    fetch(req)
      .then((networkResp) => {
        if (networkResp && networkResp.status === 200 && url.origin === self.location.origin) {
          const clone = networkResp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkResp;
      })
      .catch(() => caches.match(req))
  );
});