"use client";

import { useEffect } from "react";
import { LOCALE_COOKIE, LOCALES, negotiateLocale, type Locale } from "@/i18n/locales";

/**
 * The worker's address carries the build and the locales: a new build is a new
 * address, which makes the browser install the worker anew, and the worker
 * takes its locale list from here instead of keeping a copy.
 */
const SCRIPT_URL = `/sw.js?${new URLSearchParams({
  v: process.env.NEXT_PUBLIC_BUILD_ID ?? "0",
  locales: LOCALES.join(","),
})}`;

/**
 * The locale `/` opens in online, negotiated as the proxy does it (proxy.ts): the one
 * chosen in the switcher (its cookie), else the first of the browser's languages we have.
 */
function startLocale(): Locale {
  const chosen = new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]*)`).exec(document.cookie)?.[1];
  return negotiateLocale(navigator.languages.join(","), chosen);
}

/**
 * Registers `/sw.js`, which keeps opened pages for use without a network, and
 * tells it, on every load, the locale `/` opens in online, so with no network `/`
 * opens in the same one, also once the cookie is gone or the browser's language changed.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(SCRIPT_URL, { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        registration.active?.postMessage({ startLocale: startLocale() });
      })
      .catch(() => {
        // Without it the app works as a plain website.
      });
  }, []);
  return null;
}
