const CACHE_NAME = "segnapunti-cache-v1.2.0-tappa2";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./cards.js",
  "./app.js",
  "./manifest.json",
  "./icon.svg"
];

const OPTIONAL_IMAGES = [
  "./img/dorso.png",
  "./img/cavallo_coppe.png",
  "./img/cavallo_denari.png",
  "./img/cavallo_spade.png",
  "./img/cavallo_bastoni.png",
  "./img/ventaglio_briscola.png",
  "./img/cavallo_galoppo.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        CORE_ASSETS.map((url) =>
          fetch(url, { cache: "reload" }).then((res) => {
            if (res.ok) return cache.put(url, res);
          })
        )
      );
      await Promise.all(
        OPTIONAL_IMAGES.map((url) =>
          fetch(url, { cache: "reload" })
            .then((res) => (res.ok ? cache.put(url, res) : null))
            .catch(() => null)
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

  event.respondWith(
    fetch(req, { cache: "no-cache" })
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