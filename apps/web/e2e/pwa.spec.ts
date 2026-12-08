import { expect, test } from "@playwright/test";
import { FULL_STEP } from "./helpers";

test("the manifest describes an installable Helpino app", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({
    name: "Helpino",
    short_name: "Helpino",
    start_url: "/",
    display: "standalone",
  });
  const sizes = manifest.icons.map(
    (icon: { sizes: string; purpose: string }) => `${icon.sizes} ${icon.purpose}`,
  );
  expect(sizes).toEqual(expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]));
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"]).toBe("image/png");
  }
});

test("Chrome finds nothing that stops installing the app", async ({ page }) => {
  await page.goto("/en");
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
  const { url } = await cdp.send("Page.getAppManifest");
  expect(url).toMatch(/\/manifest\.webmanifest$/);
});

test("a guide page opened once opens again with no network", async ({ page, context }) => {
  await page.goto(`/en${FULL_STEP}`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The first visit installs the worker; the page it controls is the one kept.
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Log in with your NIF and password",
  );
  await expect(page.getByRole("img", { name: /^Screenshot:/ })).toBeVisible();

  // A page never opened gets the offline page, not the browser's error.
  await page.goto("/ru/pt/fatura-recibo/amount");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Нет подключения к интернету");
  await context.setOffline(false);
});
