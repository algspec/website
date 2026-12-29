// Captures approved local visual baselines for key pages at 360, 768 and 1440 px in both themes.
// Not responsible for functional assertions or for comparing against the external reference site during CI.
// Run with --update-snapshots after an approved visual change.
import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 768, height: 900 },
  { width: 1440, height: 1000 },
];
const PAGES = [
  { name: "home", path: "/" },
  { name: "browse", path: "/specs/" },
  { name: "release", path: "/specs/sliding-argmax-deque/1.0.1/" },
  { name: "compare", path: "/compare/?a=sliding-argmax-deque@1.0.1&b=binary-fuse-filter@1.0.0" },
  { name: "contribute", path: "/contribute/" },
];

async function prepare(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  if (path.startsWith("/compare/")) {
    await expect(page.locator("#compare-status")).toContainText("Comparing 2 exact releases");
  }
  await expect(page.locator("main#main-content")).toBeVisible();
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`${theme} theme visual baselines`, () => {
    test.use({ colorScheme: theme });

    for (const pageDefinition of PAGES) {
      for (const viewport of VIEWPORTS) {
        test(`${pageDefinition.name} at ${viewport.width}px`, async ({ page }) => {
          await page.setViewportSize(viewport);
          await prepare(page, pageDefinition.path);
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          await expect(page).toHaveScreenshot(
            `${pageDefinition.name}-${theme}-${viewport.width}.png`,
            {
              fullPage: false,
              animations: "disabled",
              maxDiffPixelRatio: 0.02,
            },
          );
        });
      }
    }
  });
}
