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

/** Registers `/sw.js`, which keeps opened pages for use without a network. */
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(SCRIPT_URL, { scope: "/" }).catch(() => {
        // Without it the app works as a plain website.
      });
    }
  }, []);
  return null;
}
