// Helpino's service worker (M3): keeps the pages a person opened, so a guide
// opened once opens again with no network. Network first, so an online visit
// always gets the current page; the cache answers only when the network fails.
// No push here (M3s/M6), and no offline data (M4).
//
// The app registers it as `/sw.js?v=<build>&locales=<LOCALES>` (components/service-worker.tsx),
// so this file holds no copy of the locale list, and each build's new URL installs the worker anew.
//
// Two caches:
// - `helpino-offline-<build>`: every locale's offline page (and its stylesheets), filled on
//   install. A new build fills its own and deletes the old one, so the offline page always
//   matches the build's assets.
// - `helpino-pages`: the pages and assets the person opened. It outlives builds, so a deploy
//   does not lose the guides they saved, and keeps the newest MAX_PAGES entries. It also
//   holds the language chosen in the switcher (the page tells the worker) and the locale of
//   the last page opened online: with no network the start page (`/`) opens in the chosen
//   one, as the proxy does online, else in the last one.

const params = new URL(self.location.href).searchParams;
const VERSION = params.get("v") || "0";
const LOCALES = (params.get("locales") || "").split(",").filter(Boolean);
if (LOCALES.length === 0) LOCALES.push("en");
const DEFAULT_LOCALE = LOCALES.includes("en") ? "en" : LOCALES[0];

const OFFLINE_CACHE = `helpino-offline-${VERSION}`;
const PAGES_CACHE = "helpino-pages";
const MAX_PAGES = 200;
// Synthetic keys: the fetch handler never sees `/__` paths, and the trimming skips them.
const LOCALE_KEY = "/__sw/locale";
const CHOSEN_KEY = "/__sw/chosen";
const isOwnKey = (request) => new URL(request.url).pathname.startsWith("/__sw/");

const offlinePage = (locale) => `/${locale}/offline`;
const localeOf = (pathname) => {
  const segment = pathname.split("/")[1] ?? "";
  return LOCALES.includes(segment) ? segment : undefined;
};

self.addEventListener("install", (event) => {
  event.waitUntil(precacheOfflinePages().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== OFFLINE_CACHE && key !== PAGES_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// The page sends the language chosen in the switcher (components/service-worker.tsx).
self.addEventListener("message", (event) => {
  const locale = event.data?.chosenLocale;
  if (typeof locale !== "string" || !LOCALES.includes(locale)) return;
  event.waitUntil(
    caches.open(PAGES_CACHE).then((cache) => cache.put(CHOSEN_KEY, new Response(locale))),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Dev-server live reload and the like are left to the network alone.
  if (url.pathname.startsWith("/_next/webpack-hmr") || url.pathname.startsWith("/__")) return;
  event.respondWith(networkFirst(event, url));
});

/** Each locale's offline page, with the stylesheets it links, so it is never shown unstyled. */
async function precacheOfflinePages() {
  const cache = await caches.open(OFFLINE_CACHE);
  await cache.addAll(LOCALES.map(offlinePage));
  const styles = new Set();
  for (const request of await cache.keys()) {
    const html = await (await cache.match(request)).text();
    for (const [tag] of html.matchAll(/<link\b[^>]*>/g)) {
      const href = /\bhref="([^"]+)"/.exec(tag)?.[1];
      if (/\brel="stylesheet"/.test(tag) && href) styles.add(href.replaceAll("&amp;", "&"));
    }
  }
  // Best effort: a stylesheet that fails to load must not keep the worker from installing.
  await Promise.all([...styles].map((href) => cache.add(href).catch(() => {})));
}

async function networkFirst(event, url) {
  const { request } = event;
  try {
    const response = await fetch(request);
    // Only whole, same-origin answers: never a redirect (`/` depends on the visitor).
    if (response.ok && response.type === "basic" && !response.redirected) {
      const copy = response.clone();
      const locale = request.mode === "navigate" ? localeOf(url.pathname) : undefined;
      event.waitUntil(keep(request, copy, locale));
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request, { ignoreVary: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
      const locale = localeOf(url.pathname) ?? (await rememberedLocale());
      // The start page goes where the proxy would send it online: a redirect, so the address,
      // relative links and the router all see `/<locale>`, kept or not.
      if (url.pathname === "/") return Response.redirect(`/${locale}`, 302);
      const offline = await caches.match(offlinePage(locale), { cacheName: OFFLINE_CACHE });
      if (offline) return offline;
    }
    throw error;
  }
}

/** Keeps an opened page or asset, notes the locale of a page, and drops the oldest entries. */
async function keep(request, response, locale) {
  const cache = await caches.open(PAGES_CACHE);
  await cache.put(request, response);
  if (locale) await cache.put(LOCALE_KEY, new Response(locale));
  // keys() lists entries in the order they were written, and writing a key again moves it
  // to the end (Cache API spec; checked in Chromium): the first ones are the least recent.
  const keys = (await cache.keys()).filter((key) => !isOwnKey(key));
  await Promise.all(keys.slice(0, -MAX_PAGES).map((key) => cache.delete(key)));
}

/** The language chosen in the switcher, else that of the last page opened online, else the default. */
async function rememberedLocale() {
  for (const key of [CHOSEN_KEY, LOCALE_KEY]) {
    const stored = await caches.match(key, { cacheName: PAGES_CACHE });
    const locale = stored && (await stored.text());
    if (locale && LOCALES.includes(locale)) return locale;
  }
  return DEFAULT_LOCALE;
}
