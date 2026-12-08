"use client";

import { useEffect } from "react";
import { LOCALES } from "@/i18n/locales";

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
 * Registers `/sw.js`, which keeps opened pages for use without a network, and
 * asks it on every load to note the locale `/` opens in online, so with no network `/`
 * opens in the same one, also once the cookie is gone or the browser's language changed.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(SCRIPT_URL, { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        registration.active?.postMessage({ noteStartLocale: true });
      })
      .catch(() => {
        // Without it the app works as a plain website.
      });
  }, []);
  return null;
}
