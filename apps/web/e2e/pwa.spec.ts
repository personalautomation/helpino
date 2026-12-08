import { expect, test, type Page } from "@playwright/test";
import { FULL_STEP, LOCALES, SLOGANS } from "./helpers";

/** Opens a page and reloads it once the service worker controls it, so the worker keeps it. */
async function openUnderWorker(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The first visit installs the worker; the page it controls is the one kept.
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
}

/** Waits until the worker has noted the locale `/` opens in online, before going offline. */
async function startLocaleNoted(page: Page, locale: string): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const stored = await caches.match("/__sw/start", { cacheName: "helpino-pages" });
        return stored ? stored.text() : null;
      }),
    )
    .toBe(locale);
}

/** The key the noted locale was asked with: the build, the cookie and the browser's languages. */
const startKey = (page: Page) =>
  page.evaluate(async () => {
    const stored = await caches.match("/__sw/start", { cacheName: "helpino-pages" });
    return stored?.headers.get("x-helpino-key") ?? null;
  });

// Records the page's own `register()` call (the first one), so a test can wait for it.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const container = ServiceWorkerContainer.prototype;
    const register = container.register;
    container.register = function (...args) {
      const done = register.apply(this, args);
      const w = window as { pageRegistered?: Promise<unknown> };
      w.pageRegistered ??= done.catch(() => undefined);
      return done;
    };
  });
});

/**
 * Resolves once a shown page has sent the message it sends after registering its worker:
 * the page's `register()` has settled, the task it settled in has run (the component then
 * waits on `ready`, before this does), and the worker is active.
 */
const pageMessagesSent = async (page: Page) => {
  await page.waitForFunction(() => "pageRegistered" in window);
  await page.evaluate(async () => {
    await (window as { pageRegistered?: Promise<unknown> }).pageRegistered;
    await new Promise((resolve) => setTimeout(resolve));
    await navigator.serviceWorker.ready;
  });
};

/** Asks the active worker to note where `/` goes, as a shown page does; returns the inputs. */
const askWorker = async (page: Page) => {
  await pageMessagesSent(page);
  return page.evaluate(async () => {
    // No cookie in the test that uses it.
    const inputs = `|${navigator.languages.join(",")}`;
    (await navigator.serviceWorker.ready).active?.postMessage({ noteStartLocale: inputs });
    return inputs;
  });
};

const cacheNames = (page: Page) => page.evaluate(async () => (await caches.keys()).sort());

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
  await openUnderWorker(page, `/en${FULL_STEP}`);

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

test.describe("in a browser that asks servers for Russian", () => {
  // The header the proxy reads, not `navigator.languages`: a browser may send fewer
  // languages than it lists, and the start page must follow what the proxy sees.
  test.use({ locale: "en-US", extraHTTPHeaders: { "Accept-Language": "ru" } });

  test("with no network the start page opens in the language asked for, as online", async ({
    page,
    context,
  }) => {
    // No language chosen; an English link opened online. Online `/` opens Russian.
    // `/` (the manifest's start_url) is never kept: online it redirects per visitor.
    await openUnderWorker(page, `/en${FULL_STEP}`);
    await startLocaleNoted(page, "ru");
    await context.setOffline(true);
    await page.goto("/");
    await expect(page).toHaveURL(/\/ru$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Нет подключения к интернету");

    // Once the landing page itself was opened, `/` brings it back.
    await context.setOffline(false);
    await page.goto("/ru");
    await page.goto(`/en${FULL_STEP}`);
    await startLocaleNoted(page, "ru");
    await context.setOffline(true);
    await page.goto("/");
    await expect(page).toHaveURL(/\/ru$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(SLOGANS.ru);
    await context.setOffline(false);
  });
});

test("with no network the start page opens in the chosen language, as online", async ({
  page,
  context,
}) => {
  // Russian chosen in the switcher, then an English link opened online.
  await page.goto(`/en${FULL_STEP}`);
  await page.locator(".switcher summary").click();
  await page.getByRole("link", { name: "Русский" }).click();
  await expect(page).toHaveURL(new RegExp(`/ru${FULL_STEP}$`));
  await openUnderWorker(page, `/ru${FULL_STEP}`);
  await openUnderWorker(page, `/en${FULL_STEP}`);
  await startLocaleNoted(page, "ru");

  await context.setOffline(true);
  await page.goto("/");
  await expect(page).toHaveURL(/\/ru$/);
  await context.setOffline(false);
});

test("once the chosen language is forgotten, the start page with no network forgets it too", async ({
  page,
  context,
}) => {
  await page.goto(`/en${FULL_STEP}`);
  await page.locator(".switcher summary").click();
  await page.getByRole("link", { name: "Русский" }).click();
  await openUnderWorker(page, `/ru${FULL_STEP}`);
  // Asked with the cookie: no earlier answer, from before the choice, can still land.
  await expect.poll(() => startKey(page)).toMatch(/^[^|]+\|ru\|/);
  await startLocaleNoted(page, "ru");
  await pageMessagesSent(page);

  // The cookie expires or is cleared in another tab: online `/` follows the browser's
  // language again. This tab, shown again without a reload, tells the worker. (Headless
  // Chromium does not hide a tab put behind another, so the event is sent by hand.)
  await context.clearCookies();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await startLocaleNoted(page, "en");
  await context.setOffline(true);
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await context.setOffline(false);
});

test("the server is asked where `/` goes only when the cookie or languages changed", async ({
  page,
  context,
}) => {
  await openUnderWorker(page, `/en${FULL_STEP}`);
  await startLocaleNoted(page, "en");
  const asks: string[] = [];
  context.on("request", (request) => {
    if (request.method() === "HEAD" && new URL(request.url()).pathname === "/") {
      asks.push(request.url());
    }
  });
  await page.reload();
  await page.goto(`/en${FULL_STEP.replace(/[^/]+$/, "")}`);
  await page.waitForLoadState("networkidle");
  expect(asks).toEqual([]);

  // An answer kept "in the future" (the clock was ahead then and set back since) is stale.
  await page.evaluate(async () => {
    const cache = await caches.open("helpino-pages");
    const kept = await cache.match("/__sw/start");
    const headers = new Headers(kept?.headers);
    headers.set("x-helpino-asked-at", String(Date.now() + 365 * 24 * 60 * 60 * 1000));
    await cache.put("/__sw/start", new Response(await kept?.text(), { headers }));
  });
  await page.reload();
  await expect.poll(() => asks.length).toBeGreaterThan(0);
  asks.length = 0;

  // A language chosen: the server is asked again.
  await page.locator(".switcher summary").click();
  await page.getByRole("link", { name: "Русский" }).click();
  await startLocaleNoted(page, "ru");
  expect(asks.length).toBeGreaterThan(0);
});

test("a new build replaces the offline pages and keeps the opened ones", async ({
  page,
  context,
}) => {
  await openUnderWorker(page, `/en${FULL_STEP}`);
  const scriptURL = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? "");
  const params = new URL(scriptURL).searchParams;
  // The worker learns the locales from the app, so a new locale gets its offline page.
  expect(params.get("locales")).toBe(LOCALES.join(","));
  const version = params.get("v");
  expect(version).toBeTruthy();
  expect(await cacheNames(page)).toEqual([`helpino-offline-${version}`, "helpino-pages"]);

  // Where `/` goes is noted with the build: the next build asks again for the same inputs,
  // since it may add a locale or change the rule.
  const inputs = await askWorker(page);
  await expect.poll(() => startKey(page)).toBe(`${version}|${inputs}`);

  // A cache of an earlier worker, and the worker of the next build.
  await page.evaluate(() => caches.open("helpino-v1"));
  // The page registers its own worker once hydrated; under load that can come late and
  // replace the next build's worker below. askWorker above waited for it to finish.
  await page.evaluate(
    (locales) => navigator.serviceWorker.register(`/sw.js?v=e2e-next&locales=${locales}`),
    LOCALES.join(","),
  );
  await expect.poll(() => cacheNames(page)).toEqual(["helpino-offline-e2e-next", "helpino-pages"]);
  await askWorker(page);
  await expect.poll(() => startKey(page)).toBe(`e2e-next|${inputs}`);
  const offlineEntries = await page.evaluate(async () => {
    const cache = await caches.open("helpino-offline-e2e-next");
    return (await cache.keys()).map((request) => new URL(request.url).pathname);
  });
  expect(offlineEntries).toEqual(expect.arrayContaining(LOCALES.map((l) => `/${l}/offline`)));
  // Their stylesheets come along, so an offline page is never shown unstyled.
  expect(offlineEntries.some((path) => path.endsWith(".css"))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Log in with your NIF and password",
  );
  await context.setOffline(false);
});

test("the kept pages are bounded, and the start language survives the trimming", async ({
  page,
}) => {
  await openUnderWorker(page, `/en${FULL_STEP}`);
  // MAX_PAGES in public/sw.js.
  const cap = 200;
  await page.evaluate(async (count) => {
    const cache = await caches.open("helpino-pages");
    for (let i = 0; i < count; i++) await cache.put(`/filler/${i}`, new Response(""));
  }, cap + 20);
  await page.reload();
  const kept = async () =>
    page.evaluate(async () => {
      const cache = await caches.open("helpino-pages");
      return (await cache.keys()).map((request) => new URL(request.url).pathname);
    });
  await expect.poll(async () => (await kept()).length).toBeLessThanOrEqual(cap + 1);
  const paths = await kept();
  expect(paths).toContain("/__sw/start");
  expect(paths).toContain(`/en${FULL_STEP}`);
  expect(paths).not.toContain("/filler/0");
});
