import { getLocale } from "next-intl/server";
import { MessagePage } from "@/components/message-page";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/locales";

// An unknown guide or step under a known locale: the message in that locale.
export default async function NotFound() {
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : DEFAULT_LOCALE;
  return <MessagePage locale={locale} namespace="notFound" path="" />;
}
