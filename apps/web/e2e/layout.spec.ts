import { expect, test } from "@playwright/test";
import { FULL_STEP, GUIDE, LOCALES, sidewaysOverflow } from "./helpers";

// Runs in each layout project: phone (390), tablet (820), desktop (1440).

test("a guide step has the shape of the layout", async ({ page }, testInfo) => {
  await page.goto(`/en${FULL_STEP}`);
  const main = page.getByRole("main");
  const stepList = page.getByRole("navigation", { name: "Steps" });
  const overview = page.locator(".aside-overview");
  const nav = page.getByRole("navigation", { name: "Step navigation" });
  await expect(main.getByText(/^Step 2 of \d+$/)).toBeVisible();
  await expect(nav.getByRole("link", { name: "Back" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Next" })).toBeVisible();

  const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
  switch (testInfo.project.name) {
    case "phone":
      // One step per screen: no step list beside it, the list one link away.
      await expect(stepList).toBeHidden();
      await expect(main.getByRole("link", { name: "All steps" })).toBeVisible();
      break;
    case "tablet": {
      await expect(stepList).toBeVisible();
      await expect(overview).toBeHidden();
      expect((await box(".guide-aside")).x).toBeLessThan((await box("main")).x);
      break;
    }
    case "desktop": {
      await expect(stepList).toBeVisible();
      await expect(overview).toBeVisible();
      expect((await box(".guide-aside")).x).toBeLessThan((await box("main")).x);
      // The screenshot beside the text, not under it.
      const text = await box(".step-text");
      const shot = await box(".step-shot");
      expect(shot.x).toBeGreaterThanOrEqual(text.x + text.width);
      expect(shot.y).toBeLessThan(text.y + text.height);
      break;
    }
  }
});

test("no page scrolls sideways in any locale", async ({ page }) => {
  for (const locale of LOCALES) {
    for (const path of ["", GUIDE, FULL_STEP]) {
      await page.goto(`/${locale}${path}`);
      expect(await sidewaysOverflow(page), `/${locale}${path}`).toBeLessThanOrEqual(0);
    }
  }
});

test("a right-to-left page mirrors without scrolling sideways", async ({ page }) => {
  // No pilot locale is right to left yet: force the direction on a real page.
  await page.goto(`/en${FULL_STEP}`);
  await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"));
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  const brand = (await page.locator(".brand").boundingBox())!;
  expect(brand.x + brand.width).toBeGreaterThan((page.viewportSize()?.width ?? 0) / 2);
});
