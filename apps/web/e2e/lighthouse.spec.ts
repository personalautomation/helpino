import { createServer } from "node:net";
import { chromium, expect, test } from "@playwright/test";
import lighthouse, { desktopConfig } from "lighthouse";
import { FULL_STEP } from "./helpers";

// Lighthouse's accessibility audits on the landing page and a guide step, in
// both form factors; every applicable audit must pass. Against localhost only:
// deployed previews sit behind deployment protection.
test.skip(({ baseURL }) => !/localhost$|127\.0\.0\.1$/.test(new URL(baseURL ?? "").hostname));
// Each run has its own chromium: they need not wait for one another.
test.describe.configure({ mode: "parallel" });

/** A port nobody listens on, for chromium's debugging protocol. */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

for (const formFactor of ["mobile", "desktop"] as const) {
  for (const path of ["/en", `/en${FULL_STEP}`]) {
    test(`accessibility of ${path} (${formFactor})`, async ({ baseURL }) => {
      test.setTimeout(120_000);
      const port = await freePort();
      const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
      try {
        const result = await lighthouse(
          new URL(path, baseURL).href,
          { port, onlyCategories: ["accessibility"], output: "json", logLevel: "error" },
          formFactor === "desktop" ? desktopConfig : undefined,
        );
        const lhr = result?.lhr;
        expect(lhr?.runtimeError).toBeUndefined();
        const failed = Object.values(lhr?.audits ?? {})
          .filter((audit) => audit.scoreDisplayMode === "binary" && audit.score === 0)
          .map((audit) => `${audit.id}: ${audit.title}`);
        expect(failed).toEqual([]);
        expect(lhr?.categories["accessibility"]?.score).toBe(1);
      } finally {
        await browser.close();
      }
    });
  }
}
