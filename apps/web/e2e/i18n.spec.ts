import { expect, test } from "@playwright/test";
import { FULL_STEP, GUIDE, LOCALES, SLOGANS } from "./helpers";

test.describe("the root sends each visitor to their language", () => {
  for (const [header, locale] of [
    ["pt", "pt-PT"],
    ["pt-BR,pt;q=0.9", "pt-BR"],
    ["ru-RU,ru;q=0.9,en;q=0.8", "ru"],
    ["uk", "uk"],
    ["en-GB", "en"],
    ["de-DE,de;q=0.9", "en"],
  ] as const) {
    test(`Accept-Language ${header} → /${locale}`, async ({ request }) => {
      const response = await request.get("/", {
        headers: { "Accept-Language": header },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(307);
      expect(new URL(response.headers()["location"] ?? "", "http://x").pathname).toBe(`/${locale}`);
    });
  }
});

test.describe("the landing page in each locale", () => {
  for (const locale of LOCALES) {
    test(`${locale}: slogan, guide link, lang and dir`, async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(SLOGANS[locale]);
      await expect(page.getByRole("link", { name: "Issue a fatura-recibo" })).toHaveAttribute(
        "href",
        `/${locale}${GUIDE}`,
      );
    });
  }
});

test("guide pages carry the lang and dir of their locale", async ({ page }) => {
  for (const path of [GUIDE, FULL_STEP]) {
    await page.goto(`/uk${path}`);
    await expect(page.locator("html")).toHaveAttribute("lang", "uk");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  }
});

test("the switcher opens the same page in the chosen locale, and / remembers it", async ({
  page,
}) => {
  await page.goto(`/en${FULL_STEP}`);
  await page.locator(".switcher summary").click();
  await page.getByRole("link", { name: "Português (Brasil)" }).click();
  await expect(page).toHaveURL(new RegExp(`/pt-BR${FULL_STEP}$`));
  await expect(page.getByText(/^Passo 2 de \d+$/)).toBeVisible();

  await page.goto("/");
  await expect(page).toHaveURL(/\/pt-BR$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(SLOGANS["pt-BR"]);
});

test("a language opened in a new tab by a middle click is remembered, a right click is not", async ({
  page,
  context,
}) => {
  await page.goto(`/en${FULL_STEP}`);
  await page.locator(".switcher summary").click();
  const opened = context.waitForEvent("page");
  await page.getByRole("link", { name: "Русский" }).click({ button: "middle" });
  await (await opened).close();
  // A right click only opens the menu (copy the link, a private window): no choice made.
  await page.getByRole("link", { name: "English" }).click({ button: "right" });

  await page.goto("/");
  await expect(page).toHaveURL(/\/ru$/);
});

test.describe("an unknown address shows a page-not-found page", () => {
  for (const path of [
    "/xx",
    "/de/pt/fatura-recibo",
    "/en/pt/nope",
    `/ru${GUIDE}/nope`,
    "/en/zz/x",
  ]) {
    test(path, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
      await page.getByRole("link", { name: "Go to the home page" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(SLOGANS.en);
    });
  }
});
