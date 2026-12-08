import type { Metadata } from "next";
import { MessageMain } from "@/components/message-page";
import { Brand } from "@/components/site-header";
import en from "@/messages/en.json";
import "./globals.css";

export const metadata: Metadata = { title: `${en.notFound.title} · Helpino` };

// Every unknown address (locale, guide or step: the static routes take no
// other params) lands here. With no locale to speak, English, the default;
// the way home goes to `/`, which opens the visitor's language.
export default function GlobalNotFound() {
  return (
    <html lang="en" dir="ltr">
      <body>
        <a className="skip-link" href="#content">
          {en.common.skipToContent}
        </a>
        <header className="site-header">
          <Brand href="/" homeSuffix={en.common.homeSuffix} />
        </header>
        <MessageMain {...en.notFound} home="/" />
      </body>
    </html>
  );
}
