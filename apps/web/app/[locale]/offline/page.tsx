import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MessageMain } from "@/components/message-page";
import { SiteHeader } from "@/components/site-header";
import { pageLocale } from "@/lib/load-guide";

export const metadata: Metadata = { robots: { index: false } };

// What the service worker shows for a page it has not kept, with no network.
export default async function Offline({ params }: PageProps<"/[locale]/offline">) {
  const locale = pageLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "offline" });
  return (
    <>
      <SiteHeader locale={locale} pathFor={(l) => `/${l}/offline`} />
      <MessageMain title={t("title")} body={t("body")} back={t("back")} home={`/${locale}`} />
    </>
  );
}
