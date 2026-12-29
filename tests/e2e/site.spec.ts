// Pins the main visitor journeys: find, browse, compare, exact download, contribute and author.
// Not responsible for testing Node.js validator rules or Cloudflare host configuration.
// Run by pnpm test:e2e against the built preview server.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const baseURL = "http://127.0.0.1:4321";

test.describe("homepage", () => {
  test("states the product and navigates search to the local fragment", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Give your coding agent an algorithm you can check.",
      }),
    ).toBeVisible();
    await expect(page.getByText("with or without AI.")).toBeVisible();
    await expect(
      page.getByAltText("An open book with a marble run flowing across its pages"),
    ).toBeVisible();
    await page.getByLabel("What are you trying to do?").fill("sliding window maximum index");
    await page.getByRole("button", { name: "Find an algorithm" }).click();
    await expect(page).toHaveURL(/\/specs\/#q=sliding%20window%20maximum%20index/);
    await expect(page.locator("#catalog-search")).toHaveValue("sliding window maximum index");
    await expect(page.locator('[data-result-id="sliding-argmax-deque"]')).toBeVisible();
  });

  test("shows the worked tie example and links to the exact case", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Try a 30-second challenge")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Same input. Same maximums. Different positions." }),
    ).toBeVisible();
    await expect(page.locator("#worked-example")).toContainText("Keeps the earlier equal value");
    await expect(page.locator("#worked-example")).toContainText("[0,1]");
    await expect(page.locator("#worked-example")).toContainText("[1,1]");
    await expect(page.locator("#worked-example")).toContainText(
      "Draft — not independently reviewed",
    );
    await expect(page.getByRole("link", { name: "View the specification" })).toHaveAttribute(
      "href",
      "/specs/sliding-argmax-deque/1.0.1/",
    );
    await expect(page.getByRole("button", { name: "Copy this test case" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /sliding-argmax-deque@1\.0\.1, fixture tie/ }),
    ).toHaveAttribute("href", "/specs/sliding-argmax-deque/1.0.1/#case-tie");
    await expect(page.locator("#case-tie")).toContainText('{"x": [5, 5, 1], "k": 2}');
    await expect(page.locator("#case-tie")).toContainText("[0, 1]");
  });

  test("opens the current editorial need with the release selected", async ({ page }) => {
    await page.goto("/");
    const needLink = page.getByRole("link", { name: /Open a report with this release selected/ });
    await expect(needLink).toBeVisible();
    await needLink.click();
    await expect(page.locator("#report-id")).not.toHaveValue("");
    await expect(page.locator("#report-version")).not.toHaveValue("");
    await expect(page.locator("#report-preview")).toHaveValue(
      /Exact release version: \d+\.\d+\.\d+/,
    );
  });
});

test.describe("browse, search and filters", () => {
  test("server-rendered alphabetical index works and local search ranks aliases", async ({
    page,
  }) => {
    await page.goto("/specs/");
    await expect(page.locator(".result-item")).toHaveCount(10);
    const input = page.locator("#catalog-search");
    await input.fill("sliding window maximum index");
    await input.press("Enter");
    await expect(page).toHaveURL(/\/specs\/#q=sliding%20window%20maximum%20index/);
    const result = page.locator('[data-result-id="sliding-argmax-deque"]');
    await expect(result).toBeVisible();
    await expect(result).toContainText("Matched alias");
    await expect(page.locator("#drafts-heading")).toBeVisible();
    await expect(page.locator("#result-count")).toContainText("1");
  });

  test("offers labeled partial matches and individual filter removal", async ({ page }) => {
    await page.goto("/specs/#q=track%20the%20first%20maximum%20in%20a%20moving%20window");
    await expect(page.locator("#partial-notice")).toBeVisible();
    await expect(page.locator("#partial-notice")).toContainText("Partial matches only");
    await expect(page.locator('[data-result-id="sliding-argmax-deque"]')).toBeVisible();

    await page.goto("/specs/?task=approximate-membership");
    await expect(page.locator("#result-count")).toContainText("4");
    await expect(page.locator("#active-filters .tag")).toHaveCount(1);
    await page.locator("#active-filters .tag").click();
    await expect(page).not.toHaveURL(/task=/);
    await expect(page.locator("#result-count")).toContainText("10");
  });

  test("keeps the alphabetical index and offers retry when the index fetch fails", async ({
    page,
  }) => {
    let fail = true;
    await page.route("**/data/v1/search-index.json", (route) => {
      if (fail) return route.abort();
      return route.continue();
    });
    await page.goto("/specs/");
    await page.locator("#catalog-search").fill("sliding window maximum index");
    await page.locator("#catalog-search").press("Enter");
    await expect(page.locator("#search-feedback")).toContainText("Search index failed to load");
    await expect(page.locator("#search-retry")).toBeVisible();
    await expect(page.locator(".result-item")).toHaveCount(10);
    fail = false;
    await page.locator("#search-retry").click();
    await expect(page.locator('[data-result-id="sliding-argmax-deque"]')).toBeVisible();
  });

  test("recovers from an empty filter selection with reset", async ({ page }) => {
    await page.goto("/specs/?task=does-not-exist");
    await expect(page.locator("#no-results")).toBeVisible();
    await expect(page.locator("#clear-filters")).toBeVisible();
    await page.locator("#clear-filters").click();
    await expect(page.locator(".result-item")).toHaveCount(10);
    await expect(page).not.toHaveURL(/does-not-exist/);
  });
});

test.describe("compare", () => {
  test("freezes browse selections as exact release keys and compares two local releases", async ({
    page,
  }) => {
    await page.goto("/specs/");
    const first = page.locator('input[data-compare-key="sliding-argmax-deque@1.0.1"]');
    const second = page.locator('input[data-compare-key="binary-fuse-filter@1.0.0"]');
    await first.check();
    await second.check();
    await expect(page.locator("#compare-bar")).toBeVisible();
    await expect(page.locator("#compare-count")).toHaveText("2");
    const link = page.locator("#compare-link");
    const href = await link.getAttribute("href");
    expect(href).toBe("/compare/?a=sliding-argmax-deque%401.0.1&b=binary-fuse-filter%401.0.0");
    await page.goto(href ?? "/compare/");
    await expect(page.locator("#compare-status")).toContainText("Comparing 2 exact releases");
    const table = page.locator(".compare-table");
    await expect(table).toBeVisible();
    await expect(table.locator("thead")).toContainText(
      "Earliest sliding maximum with a monotonic deque",
    );
    await expect(table.locator("thead")).toContainText(
      "Binary fuse filter for static approximate membership",
    );
    await expect(table).toContainText("Suitability");
    await expect(table).toContainText("Disqualifying conditions");
    await expect(table).toContainText("Guarantees");
    await expect(table).toContainText("Implementation difficulty and rationale");
    await expect(table).toContainText("Worst and amortized costs");
    await expect(table).toContainText("Practical bottlenecks");
    await expect(table).toContainText("Evidence");
    await expect(table).toContainText("Maintenance");
    await expect(table).toContainText("Alternatives");
    await expect(table).toContainText("Amortized: Unspecified");
  });

  test("rejects unknown keys without substituting a nearby release", async ({ page }) => {
    await page.goto("/compare/?a=sliding-argmax-deque@9.9.9&b=binary-fuse-filter@1.0.0");
    await expect(page.locator("#compare-errors")).toContainText("Unknown or malformed release key");
    await expect(page.locator("#compare-errors")).toContainText("No nearby version is substituted");
    await expect(page.locator(".compare-table")).toHaveCount(0);
  });

  test("supports three releases and repeats release labels in the narrow presentation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      "/compare/?a=sliding-argmax-deque@1.0.1&b=binary-fuse-filter@1.0.0&c=vector-quotient-filter@1.0.0",
    );
    await expect(page.locator(".compare-table td")).toHaveCount(27);
    const cell = page.locator(".compare-table td").first();
    await expect(cell).toHaveAttribute("data-release", /Earliest sliding maximum/);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const tableDisplay = await page
      .locator(".compare-table")
      .evaluate((element) => getComputedStyle(element).display);
    expect(tableDisplay).toBe("block");
  });
});

test.describe("exact release and current pages", () => {
  test("shows release identity, actions, stable anchors and copyable agent context", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/specs/sliding-argmax-deque/1.0.1/");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://algspec.org/specs/sliding-argmax-deque/1.0.1/",
    );
    await expect(
      page.getByRole("heading", { level: 1, name: /Earliest sliding maximum/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Download sliding-argmax-deque-1.0.1.toml" }),
    ).toHaveAttribute("href", "/specs/sliding-argmax-deque-1.0.1.toml");
    await expect(page.locator("#case-tie")).toContainText("[0, 1]");
    await expect(page.locator("#invariant-order")).toBeVisible();
    await expect(page.locator("#scenario-sensor")).toContainText("Analytical estimate");
    await expect(page.locator("#scenario-sensor")).toContainText("not measurements");
    await expect(
      page.getByRole("link", { name: /Report a counterexample/ }).last(),
    ).toHaveAttribute(
      "href",
      /\/contribute\/\?intent=counterexample&id=sliding-argmax-deque&version=1\.0\.1/,
    );

    const preview = page.locator("#agent-context-preview");
    await expect(preview).toContainText(
      "Exact TOML URL: https://algspec.org/specs/sliding-argmax-deque-1.0.1.toml",
    );
    await expect(preview).toContainText("SHA-256 of original TOML: fc98ee4b");
    const countText = await page.locator("#agent-context-count").textContent();
    expect(Number((countText ?? "").replaceAll(",", ""))).toBeGreaterThan(1000);
    await page.locator("#agent-context-mode").selectOption("short");
    await expect(preview).toContainText("Omitted in this short summary");
    await expect(preview).not.toContainText("## Contract");
    const shortCount = Number(
      ((await page.locator("#agent-context-count").textContent()) ?? "0").replaceAll(",", ""),
    );
    expect(shortCount).toBeLessThan(Number((countText ?? "").replaceAll(",", "")));
    await page.locator("#agent-context-instruction").check();
    await expect(preview).toContainText("Optional editor instruction");
    await page.locator("#agent-context-copy").click();
    await expect(page.locator("#agent-context-feedback")).toContainText(
      "Copied the previewed implementation context",
    );
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("Optional editor instruction");
    expect(copied).not.toContain("## Contract");
  });

  test("downloads original bytes with the exact attachment filename", async ({ page }) => {
    await page.goto("/specs/sliding-argmax-deque/1.0.1/");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Download sliding-argmax-deque-1.0.1.toml" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("sliding-argmax-deque-1.0.1.toml");
    const path = await download.path();
    expect(path).not.toBeNull();
    const bytes = readFileSync(path ?? "");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(
      "fc98ee4b60199a143316bf02bcef389941d3e1b0396235a3e5bc5c21d21e239d",
    );
  });

  test("current page explains review pending without a rolling download link", async ({ page }) => {
    await page.goto("/specs/sliding-argmax-deque/");
    await expect(page.getByText("No current recommendation — review is pending")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open draft release 1.0.1" })).toHaveAttribute(
      "href",
      "/specs/sliding-argmax-deque/1.0.1/",
    );
    await expect(page.locator('a[href="/specs/sliding-argmax-deque.toml"]')).toHaveCount(0);
    await expect(
      page.locator('a[href="/specs/sliding-argmax-deque/1.0.0/"]').first(),
    ).toBeVisible();
  });

  test("format reference has stable field anchors and an edition selector", async ({ page }) => {
    await page.goto("/formats/1.1/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Algorithm Specification 1.1" }),
    ).toBeVisible();
    await expect(page.locator("#format-edition")).toHaveValue("/formats/1.1/");
    await expect(page.locator("#format-edition option")).toHaveText([
      "1.0 — previous edition",
      "1.1 — current",
    ]);
    for (const anchor of [
      "#field-spec-canonical-url",
      "#field-contract-inputs",
      "#field-method-steps",
      "#field-performance-basis",
      "#field-cases-input",
      "#field-reviews-result",
      "#section-publication-routes",
      "#section-migration",
    ]) {
      await expect(page.locator(anchor)).toHaveCount(1);
    }
    await expect(
      page.getByRole("link", { name: "Complete 1.1 standard (Markdown)" }),
    ).toHaveAttribute("href", "/formats/1.1/standard.md");
  });

  test("format 1.0 page is the previous edition and links to the complete standard", async ({
    page,
  }) => {
    await page.goto("/formats/");
    await expect(
      page.getByRole("link", { name: "Algorithm Specification 1.0 — previous edition" }),
    ).toHaveAttribute("href", "/formats/1.0/");
    await page.goto("/formats/1.0/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Algorithm Specification 1.0" }),
    ).toBeVisible();
    await expect(page.getByText("Previous edition — superseded by 1.1")).toBeVisible();
    await expect(page.locator("#format-edition")).toHaveValue("/formats/1.0/");
    await expect(page.locator("#format-edition option")).toHaveText([
      "1.0 — previous edition",
      "1.1 — current",
    ]);
    await expect(
      page.getByRole("link", { name: "Complete 1.0 standard (Markdown)" }),
    ).toHaveAttribute("href", "/formats/1.0/standard.md");
    const standard = await page.request.get("/formats/1.0/standard.md");
    expect(standard.status()).toBe(200);
    expect(await standard.text()).toContain("# Algorithm Specification 1.0");
  });
});

test.describe("contribute and authoring", () => {
  test("prefills pinned release context, builds a preview locally and opens only short identifiers", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(
      "/contribute/?intent=counterexample&id=sliding-argmax-deque&version=1.0.1&section=verification",
    );
    await expect(page.locator("#report-intent")).toHaveValue("counterexample");
    await expect(page.locator("#report-id")).toHaveValue("sliding-argmax-deque");
    await expect(page.locator("#report-version")).toHaveValue("1.0.1");
    await expect(page.locator("#report-format")).toHaveValue("1.1");
    await expect(page.locator("#report-page")).toHaveValue(
      "https://algspec.org/specs/sliding-argmax-deque/1.0.1/",
    );
    await expect(page.locator("#report-toml")).toHaveValue(
      "https://algspec.org/specs/sliding-argmax-deque-1.0.1.toml",
    );
    await expect(page.locator("#report-digest")).toHaveValue(
      "fc98ee4b60199a143316bf02bcef389941d3e1b0396235a3e5bc5c21d21e239d",
    );
    await page.locator("#report-case").fill("tie");
    await page.locator("#report-expected").fill("[0,1]");
    await page.locator("#report-observed").fill("[1,1]");
    const preview = page.locator("#report-preview");
    await expect(preview).toHaveValue(/Exact release version: 1\.0\.1/);
    await expect(preview).toHaveValue(/SHA-256 of original TOML: fc98ee4b/);
    await expect(preview).toHaveValue(/Case or scenario ID: tie/);
    await expect(preview).toHaveValue(/Submission status: not submitted/);
    await page.locator("#report-copy").click();
    await expect(page.locator("#report-feedback")).toContainText("Copied the report");
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("[0,1]");
    expect(copied).toContain("Not provided");
    const issueHref = await page.locator("#report-issue").getAttribute("href");
    expect(issueHref).toContain("template=counterexample.yml");
    expect(issueHref).toContain("algorithm-id=sliding-argmax-deque");
    expect(issueHref).toContain("version=1.0.1");
    expect(issueHref).toContain("case-or-scenario=tie");
    expect(issueHref).not.toContain("body=");
    const safe = page.locator("#report-safe");
    await safe.uncheck();
    await page.locator("#report-issue").click();
    await expect(page.locator("#report-feedback")).toContainText("Confirm the public-content");
    await page.goto("/contribute/");
    await expect(page.locator("#report-id")).toHaveValue("sliding-argmax-deque");
    await page.locator("#report-clear").click();
    await expect(page.locator("#report-id")).toHaveValue("");
  });

  test("authoring derives identity, shows a diff before applying and labels preliminary checks", async ({
    page,
  }) => {
    await page.goto("/contribute/");
    const authorId = "radix-2-fast-fourier-transform";
    await page.locator("#author-id").fill(authorId);
    await page.locator("#author-version").fill("1.10.3");
    await expect(page.locator("#author-filename")).toHaveText(`${authorId}-1.10.3.toml`);
    await expect(page.locator("#author-canonical")).toHaveText(
      `https://algspec.org/specs/${authorId}-1.10.3.toml`,
    );
    await expect(page.locator("#author-header")).toContainText(`id = "${authorId}"`);
    await page.locator("#author-load-starter").click();
    await expect(page.locator("#author-draft")).toHaveValue(/your-algorithm-id/);
    const before = await page.locator("#author-draft").inputValue();
    await page.locator("#author-preview-header").click();
    await expect(page.locator("#author-diff-wrap")).toBeVisible();
    await expect(page.locator("#author-diff")).toContainText(`+ id = "${authorId}"`);
    await expect(page.locator("#author-apply-header")).toBeEnabled();
    expect(await page.locator("#author-draft").inputValue()).toBe(before);
    await page.locator("#author-apply-header").click();
    expect(await page.locator("#author-draft").inputValue()).not.toBe(before);
    await expect(page.locator("#author-draft")).toHaveValue(new RegExp(`id = "${authorId}"`));
    await expect(page.locator("#author-draft")).toHaveValue(/version = "1\.10\.3"/);
    await expect(page.locator("#author-original-download")).toBeVisible();
    await page.locator("#author-check").click();
    const checkOutput = page.locator("#author-check-output");
    await expect(checkOutput).toBeVisible();
    await expect(checkOutput).toContainText("Preliminary checks only");
    await expect(checkOutput).not.toContainText("conformant");
    await expect(checkOutput).not.toContainText("Published");
  });
});

test.describe("brand assets", () => {
  test("shows the theme-matched AlgSpec logo and kit metadata", async ({ page }) => {
    await page.goto("/");
    const brand = page.getByRole("link", { name: "AlgSpec", exact: true });
    await expect(brand).toBeVisible();
    await expect(brand.locator(".brand-logo--light")).toBeVisible();
    await expect(brand.locator(".brand-logo--light")).toHaveAttribute("src", "/brand/AlgSpec.svg");
    await expect(brand.locator(".brand-logo--dark")).toBeHidden();
    await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute(
      "href",
      "/favicon.svg",
    );
    await expect(page.locator('link[rel="icon"][href="/favicon.ico"]')).toHaveCount(1);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      "href",
      "/brand/favicon.png",
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      "https://algspec.org/brand/AlgSpec.png",
    );

    await page.locator("#theme-btn").click();
    await expect(brand.locator(".brand-logo--light")).toBeHidden();
    await expect(brand.locator(".brand-logo--dark")).toBeVisible();
    await expect(brand.locator(".brand-logo--dark")).toHaveAttribute(
      "src",
      "/brand/AlgSpec-dark.svg",
    );
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/site.webmanifest");
  });

  test("serves every copied logo asset with successful responses", async ({ request }) => {
    for (const asset of [
      "/brand/AlgSpec.svg",
      "/brand/AlgSpec-dark.svg",
      "/brand/AlgSpec-mono.svg",
      "/brand/AlgSpec.png",
      "/brand/AlgSpec-dark.png",
      "/brand/AlgSpec-mono.png",
      "/brand/favicon.svg",
      "/brand/favicon.png",
      "/brand/favicon.ico",
      "/favicon.svg",
      "/favicon.ico",
    ]) {
      const response = await request.get(asset);
      expect(response.status(), asset).toBe(200);
    }
  });
});

test.describe("theme, storage and layout", () => {
  test("applies system dark preference before paint, toggles, and survives navigation", async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme: "dark" });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.locator("#theme-btn").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.goto("/specs/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await context.close();
  });

  test("keeps the theme switch usable when storage throws", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new Error("storage blocked");
        },
      });
    });
    await page.goto("/");
    const initial = await page.locator("html").getAttribute("data-theme");
    await page.locator("#theme-btn").click();
    const after = await page.locator("html").getAttribute("data-theme");
    expect(after).not.toBe(initial);
  });

  test("has no page-level horizontal scroll at 320px and keeps landmarks and skip link", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    for (const path of [
      "/",
      "/specs/",
      "/specs/sliding-argmax-deque/1.0.1/",
      "/formats/1.0/",
      "/formats/1.1/",
      "/contribute/",
      "/compare/",
    ]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} page-level horizontal overflow`).toBeLessThanOrEqual(1);
      await expect(page.locator("main#main-content")).toHaveCount(1);
      await expect(page.getByRole("link", { name: "Skip to main content" })).toHaveCount(1);
    }
  });

  test("print hides navigation and keeps notices and release identity", async ({ page }) => {
    await page.goto("/specs/sliding-argmax-deque/1.0.1/");
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".site-header")).toBeHidden();
    await expect(page.locator(".site-footer")).toBeHidden();
    await expect(page.locator(".toc")).toBeHidden();
    await expect(page.locator(".release-identity")).toBeVisible();
    await expect(page.locator("#downloads-heading")).toBeVisible();
  });
});

test.describe("HTTP delivery", () => {
  test("serves immutable pinned TOML and no-store missing alias and real 404", async ({
    request,
  }) => {
    const pinned = await request.get("/specs/sliding-argmax-deque-1.0.1.toml");
    expect(pinned.status()).toBe(200);
    expect(pinned.headers()["content-type"]).toBe("application/toml");
    expect(pinned.headers()["content-disposition"]).toBe(
      'attachment; filename="sliding-argmax-deque-1.0.1.toml"',
    );
    expect(pinned.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(
      createHash("sha256")
        .update(await pinned.body())
        .digest("hex"),
    ).toBe("fc98ee4b60199a143316bf02bcef389941d3e1b0396235a3e5bc5c21d21e239d");
    const alias = await request.get("/specs/sliding-argmax-deque.toml", { maxRedirects: 0 });
    expect(alias.status()).toBe(404);
    expect(alias.headers()["cache-control"]).toBe("no-store");
    const missing = await request.get("/not-a-real-page");
    expect(missing.status()).toBe(404);
    expect(missing.headers()["content-type"]).toContain("text/html");
    expect(await missing.text()).toContain("Page not found");
    const head = await request.head("/specs/sliding-argmax-deque-1.0.1.toml");
    expect(head.status()).toBe(200);
    expect(head.headers()["content-disposition"]).toBe(
      'attachment; filename="sliding-argmax-deque-1.0.1.toml"',
    );
    expect(await head.body()).toHaveLength(0);
    expect(baseURL).toBe("http://127.0.0.1:4321");
  });
});
