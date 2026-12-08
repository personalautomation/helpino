// Helpino's service worker (M3): keeps the pages a person opened, so a guide
// opened once opens again with no network. Network first, so an online visit
// always gets the current page; the cache answers only when the network fails.
// No push here (M3s/M6), and no offline data (M4).

const CACHE = "helpino-v1";
const LOCALES = ["en", "pt-PT", "pt-BR", "ru", "uk"];
const offlinePage = (locale) => `/${locale}/offline`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(LOCALES.map(offlinePage)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Dev-server live reload and the like are left to the network alone.
  if (url.pathname.startsWith("/_next/webpack-hmr") || url.pathname.startsWith("/__")) return;
  event.respondWith(networkFirst(event));
});

async function networkFirst(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    // Only whole, same-origin answers: never a redirect (`/` depends on the visitor).
    if (response.ok && response.type === "basic" && !response.redirected) {
      event.waitUntil(cache.put(request, response.clone()));
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreVary: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
      const locale = LOCALES.find((l) => new URL(request.url).pathname.split("/")[1] === l) ?? "en";
      const offline = await cache.match(offlinePage(locale));
      if (offline) return offline;
    }
    throw error;
  }
}
