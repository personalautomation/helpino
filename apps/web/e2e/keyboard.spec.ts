import { expect, test } from "@playwright/test";
import { FULL_STEP } from "./helpers";

// Runs in each layout project: what is on screen must be reachable by Tab alone.

for (const path of ["/en", `/en${FULL_STEP}`]) {
  test(`every control of ${path} is reached by Tab, with a visible outline`, async ({ page }) => {
    await page.goto(path);
    const controls = await page.evaluate(() => {
      const all = [
        ...document.querySelectorAll<HTMLElement>(
          "a[href], button, summary, input, select, textarea",
        ),
      ];
      return all
        .filter((el) => el.checkVisibility() || el.classList.contains("skip-link"))
        .map((el, i) => (el.dataset["kb"] = String(i)));
    });

    await page.keyboard.press("Tab");
    const first = page.locator(":focus");
    await expect(first).toHaveClass(/skip-link/);
    await expect(first).toBeInViewport();

    const reached = new Set<string>();
    for (let i = 0; i < controls.length + 5; i++) {
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        // The dev server's overlay and a Vercel preview's toolbar (shadow roots the platform
        // adds) are not part of the page.
        const foreign = ["NEXTJS-PORTAL", "VERCEL-LIVE-FEEDBACK"];
        if (!el || el === document.body || foreign.includes(el.tagName)) return null;
        const style = getComputedStyle(el);
        return {
          kb: el.dataset["kb"] ?? "",
          outline: style.outlineStyle,
          width: parseFloat(style.outlineWidth),
        };
      });
      if (focused) {
        reached.add(focused.kb);
        expect(focused.outline, `control ${focused.kb}`).not.toBe("none");
        expect(focused.width).toBeGreaterThanOrEqual(2);
      }
      await page.keyboard.press("Tab");
    }
    expect([...reached].filter(Boolean).sort()).toEqual([...controls].sort());
  });
}

test("the skip link moves focus to the content", async ({ page }) => {
  await page.goto(`/en${FULL_STEP}`);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test("the language switcher works from the keyboard", async ({ page }) => {
  await page.goto("/en");
  const summary = page.locator(".switcher summary");
  await summary.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Українська" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/uk$/);
});
