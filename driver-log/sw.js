const CACHE = "driver-log-v1";
const SHELL = [
  "/driver-log/",
  "/driver-log/index.html",
  "/driver-log/app.js",
  "/driver-log/app.css",
  "/driver-log/lib.js",
  "/driver-log/manifest.webmanifest",
  "/driver-log/icon-192.png",
  "/driver-log/icon-512.png",
  "/driver-log/vendor/leaflet.css",
  "/driver-log/vendor/leaflet.js",
  "/driver-log/vendor/images/marker-icon.png",
  "/driver-log/vendor/images/marker-icon-2x.png",
  "/driver-log/vendor/images/marker-shadow.png",
  "/driver-log/vendor/images/layers.png",
  "/driver-log/vendor/images/layers-2x.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/driver-log")) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(event.request);
        if (fresh.ok) cache.put(event.request, fresh.clone());
        return fresh;
      } catch {
        return (await cache.match(event.request)) || (await cache.match("/driver-log/index.html"));
      }
    })(),
  );
});
