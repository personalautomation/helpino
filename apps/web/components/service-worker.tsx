"use client";

import { useEffect } from "react";
import { LOCALE_COOKIE, LOCALES } from "@/i18n/locales";

/**
 * The worker's address carries the build and the locales: a new build is a new
 * address, which makes the browser install the worker anew, and the worker
 * takes its locale list from here instead of keeping a copy.
 */
const SCRIPT_URL = `/sw.js?${new URLSearchParams({
  v: process.env.NEXT_PUBLIC_BUILD_ID ?? "0",
  locales: LOCALES.join(","),
})}`;

/** What `/` depends on, as the page sees it: the switcher's cookie and the browser's languages. */
function startInputs(): string {
  const chosen = new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]*)`).exec(document.cookie)?.[1];
  return `${chosen ?? ""}|${navigator.languages.join(",")}`;
}

/**
 * Registers `/sw.js`, which keeps opened pages for use without a network. Each time the
 * page is shown (loaded, restored from the back/forward cache, or its tab brought back) it
 * asks the worker to note the locale `/` opens in online, so with no network `/` opens in
 * the same one, also once the cookie is gone or the browser's language changed. The worker
 * asks the server only when these inputs or the build changed, or a day has passed.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const post = (registration: ServiceWorkerRegistration | undefined) => {
      if (document.visibilityState !== "visible") return;
      // A new build's worker on its way takes the page over and is told then (below); the
      // old one would only ask the server once more under the build it is leaving.
      if (registration?.installing || registration?.waiting) return;
      registration?.active?.postMessage({ noteStartLocale: startInputs() });
    };
    // Tells the worker active now, not one found earlier (a deploy while the tab stays open
    // replaces it), and never waits for one: with no worker, one that failed to install, or
    // service workers refused, nothing is sent and nothing is left pending.
    const note = () =>
      void navigator.serviceWorker
        .getRegistration()
        .then(post)
        .catch(() => {});
    navigator.serviceWorker
      .register(SCRIPT_URL, { scope: "/" })
      // Without it the app works as a plain website. A failed update (no network for a new
      // build's script) leaves the worker already active, if any, which is told all the same.
      .catch(() => {})
      .then(note);
    // A worker that takes the page over (the first one, or a new build's) is told at once.
    navigator.serviceWorker.addEventListener("controllerchange", note);
    window.addEventListener("pageshow", note);
    document.addEventListener("visibilitychange", note);
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", note);
      window.removeEventListener("pageshow", note);
      document.removeEventListener("visibilitychange", note);
    };
  }, []);
  return null;
}
