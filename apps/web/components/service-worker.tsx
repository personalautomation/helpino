"use client";

import { useEffect } from "react";

/** Registers `/sw.js`, which keeps opened pages for use without a network. */
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Without it the app works as a plain website.
      });
    }
  }, []);
  return null;
}
