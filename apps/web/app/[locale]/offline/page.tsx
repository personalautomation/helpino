import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { MessagePage } from "@/components/message-page";
import type { Locale } from "@/i18n/locales";

export const metadata: Metadata = { robots: { index: false } };

// What the service worker shows for a page it has not kept, with no network.
export default async function Offline({ params }: PageProps<"/[locale]/offline">) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  return <MessagePage locale={locale} namespace="offline" path="/offline" />;
}
