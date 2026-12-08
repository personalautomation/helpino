import type en from "./messages/en.json";
import type { Locale } from "./i18n/locales";

// Typed message keys and locales for next-intl.
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof en;
  }
}

declare global {
  namespace NodeJS {
    interface ProcessEnv {
      /** This build's id, from `next.config.ts`: the service worker's version. */
      readonly NEXT_PUBLIC_BUILD_ID?: string;
    }
  }
}
