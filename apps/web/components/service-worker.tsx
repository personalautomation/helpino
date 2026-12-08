"use client";

import { useEffect } from "react";
import { isLocale, LOCALE_COOKIE, LOCALES } from "@/i18n/locales";

/**
 * The worker's address carries the build and the locales: a new build is a new
 * address, which makes the browser install the worker anew, and the worker
 * takes its locale list from here instead of keeping a copy.
 */
const SCRIPT_URL = `/sw.js?${new URLSearchParams({
  v: process.env.NEXT_PUBLIC_BUILD_ID ?? "0",
  locales: LOCALES.join(","),
})}`;

/** The language chosen in the switcher (its cookie), which `/` opens in online. */
function chosenLocale(): string | undefined {
  const value = new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]*)`).exec(document.cookie)?.[1];
  return value && isLocale(value) ? value : undefined;
}

/**
 * Registers `/sw.js`, which keeps opened pages for use without a network, and
 * tells it the chosen language, so with no network `/` opens in the same one.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(SCRIPT_URL, { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        const locale = chosenLocale();
        if (locale) registration.active?.postMessage({ chosenLocale: locale });
      })
      .catch(() => {
        // Without it the app works as a plain website.
      });
  }, []);
  return null;
}
