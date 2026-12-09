import { test } from "@playwright/test";
import { FULL_STEP, LOCALES } from "./helpers";

// A report, not a pixel baseline: the landing page and a guide step in each
// locale, in each layout project, attached to the HTML report.
for (const locale of LOCALES) {
  test(`screenshots ${locale}`, async ({ page }, testInfo) => {
    for (const [name, path] of [
      ["landing", ""],
      ["step", FULL_STEP],
    ]) {
      await page.goto(`/${locale}${path}`);
      await page.evaluate(() => document.fonts.ready);
      await testInfo.attach(`${testInfo.project.name}-${locale}-${name}.png`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
    }
  });
}
