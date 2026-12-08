import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, negotiateLocale } from "./i18n/locales";

/**
 * `/` opens the visitor's language: the one they chose before (cookie), else
 * the browser's. Every other page is static and carries its locale in the path.
 */
export function proxy(request: NextRequest) {
  const locale = negotiateLocale(
    request.headers.get("accept-language"),
    request.cookies.get(LOCALE_COOKIE)?.value,
  );
  const response = NextResponse.redirect(new URL(`/${locale}`, request.url), 307);
  // Each visitor may be sent elsewhere: no shared cache keeps one answer.
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Accept-Language, Cookie");
  return response;
}

export const config = { matcher: "/" };
