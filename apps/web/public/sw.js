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
//   holds the locale the start page (`/`) opens in online: when a shown page's cookie or
//   languages differ from those last noted, the worker asks the server where `/` goes
//   (proxy.ts: the switcher's cookie, else Accept-Language), so with no network `/` opens
//   in the same one.

const params = new URL(self.location.href).searchParams;
const VERSION = params.get("v") || "0";
const LOCALES = (params.get("locales") || "").split(",").filter(Boolean);
if (LOCALES.length === 0) LOCALES.push("en");
const DEFAULT_LOCALE = LOCALES.includes("en") ? "en" : LOCALES[0];

const OFFLINE_CACHE = `helpino-offline-${VERSION}`;
const PAGES_CACHE = "helpino-pages";
const MAX_PAGES = 200;
// Synthetic keys: the fetch handler never sees `/__` paths, and the trimming skips them.
const START_KEY = "/__sw/start";
const INPUTS_HEADER = "x-helpino-inputs";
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

// A shown page asks the worker to note where `/` goes online, with what that depends on as
// the page sees it (components/service-worker.tsx).
self.addEventListener("message", (event) => {
  const inputs = event.data?.noteStartLocale;
  if (typeof inputs === "string") event.waitUntil(noteStartLocale(inputs));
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
      event.waitUntil(keep(request, response.clone()));
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request, { ignoreVary: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
      const locale = localeOf(url.pathname) ?? (await startLocale());
      // The start page goes where the proxy would send it online: a redirect, so the address,
      // relative links and the router all see `/<locale>`, kept or not.
      if (url.pathname === "/") return Response.redirect(`/${locale}`, 302);
      const offline = await caches.match(offlinePage(locale), { cacheName: OFFLINE_CACHE });
      if (offline) return offline;
    }
    throw error;
  }
}

/** Keeps an opened page or asset, and drops the oldest entries. */
async function keep(request, response) {
  const cache = await caches.open(PAGES_CACHE);
  await cache.put(request, response);
  // keys() lists entries in the order they were written, and writing a key again moves it
  // to the end (Cache API spec; checked in Chromium): the first ones are the least recent.
  const keys = (await cache.keys()).filter((key) => !isOwnKey(key));
  await Promise.all(keys.slice(0, -MAX_PAGES).map((key) => cache.delete(key)));
}

/** Numbers each ask, so only the latest one is kept, whichever answer comes back last. */
let asks = 0;

/**
 * Asks the server where `/` goes, with the browser's own cookie and Accept-Language, and
 * keeps that locale, unless the page's inputs (the switcher's cookie and the browser's
 * languages) are those of the locale already kept: a guide view then costs no extra request.
 * HEAD: only the redirect's target is needed. The worker's own requests do not pass through
 * its fetch handler.
 */
async function noteStartLocale(inputs) {
  const cache = await caches.open(PAGES_CACHE);
  const kept = await cache.match(START_KEY);
  if (kept?.headers.get(INPUTS_HEADER) === inputs) return;
  const ask = ++asks;
  try {
    const response = await fetch("/", { method: "HEAD", cache: "no-store" });
    const locale = localeOf(new URL(response.url).pathname);
    // A later ask (a language chosen meanwhile) wins, even when its answer came first.
    if (ask !== asks || !response.ok || !locale) return;
    await cache.put(START_KEY, new Response(locale, { headers: { [INPUTS_HEADER]: inputs } }));
  } catch {
    // No network: the last locale noted stays.
  }
}

/** The locale `/` opened in online when last asked, else the default. */
async function startLocale() {
  const stored = await caches.match(START_KEY, { cacheName: PAGES_CACHE });
  const locale = stored && (await stored.text());
  return locale && LOCALES.includes(locale) ? locale : DEFAULT_LOCALE;
}
