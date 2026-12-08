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
    // The worker that is active now, not the one found at registration: a deploy while the
    // tab stays open replaces it.
    const note = () => {
      if (document.visibilityState !== "visible") return;
      const inputs = startInputs();
      void navigator.serviceWorker.ready.then((registration) =>
        registration.active?.postMessage({ noteStartLocale: inputs }),
      );
    };
    const stop = () => {
      window.removeEventListener("pageshow", note);
      document.removeEventListener("visibilitychange", note);
    };
    navigator.serviceWorker
      .register(SCRIPT_URL, { scope: "/" })
      .then(() => {
        note();
        return navigator.serviceWorker.ready;
      })
      .then(() => {
        // For the e2e tests: note()'s message, waiting on the same `ready`, is posted by now.
        document.documentElement.dataset["serviceWorker"] = "registered";
      })
      // Without it the app works as a plain website, and there is no worker to tell.
      .catch(stop);
    window.addEventListener("pageshow", note);
    document.addEventListener("visibilitychange", note);
    return stop;
  }, []);
  return null;
}
