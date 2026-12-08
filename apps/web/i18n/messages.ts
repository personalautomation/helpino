// Every locale's interface messages, imported statically: request.ts hands
// them to next-intl, and the public markdown, which renders outside a React
// request, words its headings with them too.
import en from "../messages/en.json";
import ptBR from "../messages/pt-BR.json";
import ptPT from "../messages/pt-PT.json";
import ru from "../messages/ru.json";
import uk from "../messages/uk.json";
import type { Locale } from "./locales";

export type Messages = typeof en;

export const MESSAGES: Record<Locale, Messages> = {
  en,
  "pt-PT": ptPT,
  "pt-BR": ptBR,
  ru,
  uk,
};
