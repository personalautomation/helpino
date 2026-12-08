import type { Page } from "@playwright/test";
import type { Locale } from "../i18n/locales";

export { LOCALES } from "../i18n/locales";

/** The slogan of each locale, as `docs/slogan.md` gives it. */
export const SLOGANS: Record<Locale, string> = {
  en: "Business before pleasure",
  "pt-PT": "Primeiro a obrigação, depois a devoção",
  "pt-BR": "Primeiro a obrigação, depois a diversão",
  ru: "Делу время — потехе час",
  uk: "Кінчив діло — гуляй сміло",
};

export const GUIDE = "/pt/fatura-recibo";
/** A step with every part a step can have: label, checkpoint, screenshot, words, branches. */
export const FULL_STEP = `${GUIDE}/log-in`;

/** Ids of the guide's steps, read from its overview page. */
export async function stepIds(page: Page): Promise<string[]> {
  await page.goto(`/en${GUIDE}`);
  const hrefs = await page
    .locator(".step-list a")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  return hrefs.map((href) => href.split("/").pop() ?? "");
}

/** How far the page is wider than its viewport, in CSS pixels (0 when it does not scroll sideways). */
export function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}
