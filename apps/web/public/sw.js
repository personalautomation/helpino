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
//   languages differ from those last noted, the build changed or a day has passed, the
//   worker asks the server where `/` goes (proxy.ts: the switcher's cookie, else
//   Accept-Language), so with no network `/` opens in the same one.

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
const KEY_HEADER = "x-helpino-key";
const ASKED_AT_HEADER = "x-helpino-asked-at";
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
/** The key of the ask in flight, so the same page shown twice asks only once. */
let asking = null;
/** A kept answer older than this is asked again: Accept-Language may change on its own. */
const START_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Asks the server where `/` goes, with the browser's own cookie and Accept-Language, and
 * keeps that locale. It is not asked when the locale kept is under a day old (by the device's
 * clock, which may have been set back: then it is asked) and was asked
 * by this build with the same inputs (the switcher's cookie and the browser's languages, as
 * the page sees them): a guide view then costs no extra request. The build is part of the
 * key, since a new one may add a locale or change where `/` goes.
 * HEAD: only the redirect's target is needed. The worker's own requests do not pass through
 * its fetch handler.
 */
async function noteStartLocale(inputs) {
  const key = `${VERSION}|${inputs}`;
  if (key === asking) return;
  // Every new ask, even one that turns out not to need the server, outdates the one in
  // flight: its answer is for inputs the person has since left.
  const ask = ++asks;
  asking = key;
  try {
    const cache = await caches.open(PAGES_CACHE);
    const kept = await cache.match(START_KEY);
    // An age below zero or not a number (the clock was set back since) counts as stale.
    const age = Date.now() - Number(kept?.headers.get(ASKED_AT_HEADER));
    if (kept?.headers.get(KEY_HEADER) === key && age >= 0 && age < START_MAX_AGE_MS) return;
    const response = await fetch("/", { method: "HEAD", cache: "no-store" });
    const locale = localeOf(new URL(response.url).pathname);
    if (ask !== asks || !response.ok || !locale) return;
    // A worker replaced while it asked leaves the answer to the one now active. It knows by its
    // own `redundant` state (not object identity, which no browser test pins), which arrives as
    // a queued task, so an answer may still beat it and be kept. Without `self.serviceWorker` it
    // compares script URLs, which tells a new build apart but never a changed script under the
    // same URL: that one's answer is always kept. A kept late answer is under the old build's
    // key after a deploy, asked again at the next showing; with the same build it is under the
    // same key and stands until the inputs change or a day passes.
    const replaced = self.serviceWorker
      ? self.serviceWorker.state === "redundant"
      : self.registration.active?.scriptURL !== self.location.href;
    if (replaced) return;
    const headers = { [KEY_HEADER]: key, [ASKED_AT_HEADER]: String(Date.now()) };
    await cache.put(START_KEY, new Response(locale, { headers }));
  } catch {
    // No network: the last locale noted stays.
  } finally {
    if (ask === asks) asking = null;
  }
}

/** The locale `/` opened in online when last asked, else the default. */
async function startLocale() {
  const stored = await caches.match(START_KEY, { cacheName: PAGES_CACHE });
  const locale = stored && (await stored.text());
  return locale && LOCALES.includes(locale) ? locale : DEFAULT_LOCALE;
}
