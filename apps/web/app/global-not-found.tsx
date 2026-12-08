import type { Metadata } from "next";
import { ButtonLink } from "@helpino/ui";
import en from "@/messages/en.json";
import "./globals.css";

export const metadata: Metadata = { title: `${en.notFound.title} · Helpino` };

// A URL that matches no route at all, such as an unknown locale: there is no
// locale to speak, so English, the default, with the way to the landing page.
export default function GlobalNotFound() {
  return (
    <html lang="en" dir="ltr">
      <body>
        <a className="skip-link" href="#content">
          {en.common.skipToContent}
        </a>
        <header className="site-header">
          <a className="brand" href="/">
            <span className="brand-mark" aria-hidden="true">
              H
            </span>
            Helpino<span className="visually-hidden">{en.common.homeSuffix}</span>
          </a>
        </header>
        <main id="content" className="message" tabIndex={-1}>
          <h1>{en.notFound.title}</h1>
          <p>{en.notFound.body}</p>
          <p>
            <ButtonLink href="/">{en.notFound.back}</ButtonLink>
          </p>
        </main>
      </body>
    </html>
  );
}
