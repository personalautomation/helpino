import { expect, test } from "@playwright/test";
import { FULL_STEP, GUIDE, stepIds } from "./helpers";

test("a step shows every part of the step", async ({ page }) => {
  await page.goto(`/en${FULL_STEP}`);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(
    "Log in with your NIF and password",
  );
  await expect(main.getByText(/stay on the "NIF" tab/)).toBeVisible();
  // The portal's Portuguese label, next to its translation.
  const label = main.locator('[lang="pt-PT"]', { hasText: "Autenticar" }).first();
  await expect(label).toBeVisible();
  await expect(label.locator("xpath=..")).toContainText("Autenticar (Log in)");
  await expect(main.getByRole("heading", { name: "You should now see" })).toBeVisible();
  await expect(main.getByText("You are logged in.")).toBeVisible();
  const shot = main.getByRole("img", { name: /^Screenshot: Autenticação de Contribuinte/ });
  await expect(shot).toBeVisible();
  expect(await shot.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(main.locator("figcaption")).toContainText("The login form with the NIF tab open");
  await expect(main.getByRole("heading", { name: "Words on this step" })).toBeVisible();
  await expect(main.locator("dt", { hasText: "NIF" })).toBeVisible();
  await expect(main.getByText(/^Your tax number in Portugal/)).toBeVisible();
  await expect(main.getByRole("heading", { name: "Something different?" })).toBeVisible();
  const branch = main.getByText("I don't remember my password");
  await expect(main.getByText(/tap "Recuperar senha"/)).toBeHidden();
  await branch.click();
  await expect(main.getByText(/tap "Recuperar senha"/)).toBeVisible();
});

test("a navigate step links to the portal in a new tab", async ({ page }) => {
  await page.goto(`/en${GUIDE}/open-portal`);
  const link = page.getByRole("link", { name: /Open Portal das Finanças.*new tab/ });
  await expect(link).toHaveAttribute("href", "https://www.portaldasfinancas.gov.pt/");
  await expect(link).toHaveAttribute("target", "_blank");
});

test("every guide page says the guide is a draft", async ({ page }) => {
  for (const path of [GUIDE, FULL_STEP]) {
    await page.goto(`/en${path}`);
    await expect(
      page.getByRole("note").filter({ hasText: /^Draft: this guide has not been checked/ }),
    ).toBeVisible();
  }
});

test("in another locale the interface is translated and the guide shown in English, marked", async ({
  page,
}) => {
  await page.goto(`/ru${FULL_STEP}`);
  await expect(page.getByText(/^Шаг 2 из \d+$/)).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: /^Черновик:/ })).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: /ещё не переведена/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveAttribute("lang", "en");
  await expect(page.getByRole("link", { name: "Далее" })).toBeVisible();

  await page.goto(`/en${FULL_STEP}`);
  await expect(page.getByText(/not translated/)).toHaveCount(0);
});

test("Back and Next walk the guide from the overview to the end", async ({ page }) => {
  const ids = await stepIds(page);
  await page.getByRole("link", { name: "Start", exact: true }).click();
  for (const [index, id] of ids.entries()) {
    await expect(page).toHaveURL(new RegExp(`/en${GUIDE}/${id}$`));
    await expect(page.getByText(`Step ${index + 1} of ${ids.length}`)).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Step navigation" });
    if (index < ids.length - 1) await nav.getByRole("link", { name: "Next" }).click();
  }
  await page
    .getByRole("navigation", { name: "Step navigation" })
    .getByRole("link", { name: "Back" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/${ids.at(-2)}$`));
  await page
    .getByRole("navigation", { name: "Step navigation" })
    .getByRole("link", { name: "Next" })
    .click();
  await page.getByRole("link", { name: "Finish" }).click();
  await expect(page).toHaveURL(new RegExp(`/en${GUIDE}$`));
});

test("every step is published as markdown and listed in llms.txt", async ({ page, request }) => {
  const ids = await stepIds(page);
  expect(ids.length).toBeGreaterThan(1);
  const llms = await request.get("/llms.txt");
  expect(llms.headers()["content-type"]).toContain("text/plain");
  const index = await llms.text();
  for (const id of ids) {
    const path = `/i${GUIDE}/${id}.en.md`;
    expect(index).toContain(`](${path})`);
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"]).toBe("text/markdown; charset=utf-8");
    expect(await response.text()).toMatch(/^# Issue a fatura-recibo: step \d+ of \d+\n\n## \S/);
  }
  expect((await request.get(`/i${GUIDE}/nope.en.md`)).status()).toBe(404);
});
