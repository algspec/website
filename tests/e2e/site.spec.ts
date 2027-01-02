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
    await expect(page.getByRole("heading", { level: 1, name: "Find an algorithm" })).toBeVisible();
    await expect(page).toHaveTitle("Algorithm Specifications and Test Cases | AlgSpec");
    await expect(page.locator(".hero-lede")).toContainText("implementation steps and test cases");
    await expect(page.getByText("Design Patterns for the AI Age")).toBeVisible();
    await expect(page.locator(".catalog-status")).toContainText("29 recommendations");
    const blogLink = page.getByRole("link", { name: "Introducing AlgSpec" });
    await expect(blogLink).toHaveAttribute(
      "href",
      "https://fastcodeguru.org/posts/introducing-algspec/",
    );
    await expect(blogLink).toHaveAttribute("target", "_blank");
    await expect(blogLink).toHaveAttribute("rel", /noopener/);
    await expect(
      page.getByAltText("An open book with a marble run flowing across its pages"),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse by problem" })).toHaveAttribute(
      "href",
      "/tasks/",
    );
    await page.getByLabel("What are you trying to do?").fill("sliding window maximum index");
    await page.getByRole("button", { name: "Search algorithms" }).click();
    await expect(page).toHaveURL(/\/specs\/#q=sliding%20window%20maximum%20index/);
    await expect(page.locator("#catalog-search")).toHaveValue("sliding window maximum index");
    await expect(page.locator('[data-result-id="sliding-argmax-deque"]')).toBeVisible();
  });

  test("shows the worked tie example and links to the exact case", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Try a 30-second challenge")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Which 5 wins?" })).toBeVisible();
    await expect(page.locator("#worked-example")).toContainText("Keeps the earlier equal value");
    await expect(page.locator("#worked-example")).toContainText("[0,1]");
    await expect(page.locator("#worked-example")).toContainText("[1,1]");
    await expect(page.locator("#worked-example")).toContainText("Published · AI tested");
    await expect(page.getByRole("link", { name: "View the specification" })).toHaveAttribute(
      "href",
      "/specs/sliding-argmax-deque/1.0.4/",
    );
    await expect(page.getByRole("button", { name: "Copy the test case" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /sliding-argmax-deque@1\.0\.4, test case tie/ }),
    ).toHaveAttribute("href", "/specs/sliding-argmax-deque/1.0.4/#case-tie");
    await expect(page.locator("#case-tie")).toContainText('{"x": [5, 5, 1], "k": 2}');
    await expect(page.locator("#case-tie")).toContainText("[0, 1]");
  });

  test("opens the current editorial need with the release selected", async ({ page }) => {
    await page.goto("/");
    const needLink = page.getByRole("link", { name: /Start a report/ });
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
    await expect(page.locator(".result-item")).toHaveCount(29);
    const input = page.locator("#catalog-search");
    await input.fill("sliding window maximum index");
    await input.press("Enter");
    await expect(page).toHaveURL(/\/specs\/#q=sliding%20window%20maximum%20index/);
    const result = page.locator('[data-result-id="sliding-argmax-deque"]');
    await expect(result).toBeVisible();
    await expect(result).toContainText("Match reason:");
    await expect(result).toContainText("sliding window maximum index");
    await expect(page.locator("#reviewed-heading")).toBeVisible();
    await expect(page.locator("#result-count")).toContainText("2");
  });

  test("offers labeled partial matches and individual filter removal", async ({ page }) => {
    await page.goto("/specs/#q=track%20first%20maximum%20zzzznotfound");
    await expect(page.locator("#partial-notice")).toBeVisible();
    await expect(page.locator("#partial-notice")).toContainText("Partial matches only");
    await expect(page.locator('[data-result-id="sliding-argmax-deque"]')).toBeVisible();

    await page.goto("/specs/?task=approximate-membership");
    await expect(page.locator("#result-count")).toContainText("5");
    await expect(page.locator("#active-filters .tag")).toHaveCount(1);
    await page.locator("#active-filters .tag").click();
    await expect(page).not.toHaveURL(/task=/);
    await expect(page.locator("#result-count")).toContainText("29");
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
    await expect(page.locator(".result-item")).toHaveCount(29);
    fail = false;
    await page.locator("#search-retry").click();
    await expect(page.locator('[data-result-id="sliding-argmax-deque"]')).toBeVisible();
  });

  test("recovers from an empty filter selection with reset", async ({ page }) => {
    await page.goto("/specs/?task=does-not-exist");
    await expect(page.locator("#no-results")).toBeVisible();
    await expect(page.locator("#clear-filters")).toBeVisible();
    await page.locator("#clear-filters").click();
    await expect(page.locator(".result-item")).toHaveCount(29);
    await expect(page).not.toHaveURL(/does-not-exist/);
  });
});

test.describe("compare", () => {
  test("freezes browse selections as exact release keys and compares two local releases", async ({
    page,
  }) => {
    await page.goto("/specs/");
    const first = page.locator('input[data-compare-key="sliding-argmax-deque@1.0.4"]');
    const second = page.locator('input[data-compare-key="binary-fuse-filter@1.0.3"]');
    await first.check();
    await second.check();
    await expect(page.locator("#compare-bar")).toBeVisible();
    await expect(page.locator("#compare-count")).toHaveText("2");
    const link = page.locator("#compare-link");
    const href = await link.getAttribute("href");
    expect(href).toBe("/compare/?a=sliding-argmax-deque%401.0.4&b=binary-fuse-filter%401.0.3");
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
    await expect(table).toContainText("Practical bottlenecks and hardware assumptions");
    await expect(table).toContainText("Capabilities —");
    await expect(table).toContainText("Evidence and notices");
    await expect(table).toContainText("Maintenance, maturity and license");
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
    expect(await page.locator(".compare-table td").count()).toBeGreaterThan(27);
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

  test("current page shows the published recommendation and a rolling download link", async ({
    page,
  }) => {
    await page.goto("/specs/sliding-argmax-deque/");
    await expect(
      page.getByRole("heading", { level: 2, name: "Current recommendation" }),
    ).toBeVisible();
    await expect(page.getByText("Published · AI tested").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Read the full release page" })).toHaveAttribute(
      "href",
      "/specs/sliding-argmax-deque/1.0.4/",
    );
    await expect(page.locator('a[href="/specs/sliding-argmax-deque.toml"]')).toHaveCount(1);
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
      "1.1 — previous edition",
      "1.2 — previous edition",
      "1.3 — previous edition",
      "1.4 — current",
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
    await expect(
      page.getByText("Previous edition — superseded by 1.4 (and 1.3, 1.2, 1.1)"),
    ).toBeVisible();
    await expect(page.locator("#format-edition")).toHaveValue("/formats/1.0/");
    await expect(page.locator("#format-edition option")).toHaveText([
      "1.0 — previous edition",
      "1.1 — previous edition",
      "1.2 — previous edition",
      "1.3 — previous edition",
      "1.4 — current",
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
    await expect(page.locator("#author-header")).toContainText('format = "1.4"');
    await expect(page.locator("#author-header")).toContainText(
      'format_url = "https://algspec.org/formats/1.4/"',
    );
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
      "/formats/1.2/",
      "/formats/1.3/",
      "/formats/1.4/",
      "/categories/randomized-and-probabilistic-algorithms/",
      "/tasks/",
      "/tasks/approximate-membership/",
      "/agents/",
      "/contribute/",
      "/compare/",
      "/compare/binary-fuse-filter/sliding-argmax-deque/",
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
  test("serves immutable pinned TOML, redirects the current alias and returns real 404", async ({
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
    expect(alias.status()).toBe(302);
    expect(alias.headers()["location"]).toBe("/specs/sliding-argmax-deque-1.0.4.toml");
    expect(alias.headers()["cache-control"]).toBe("no-store");
    const missingAlias = await request.get("/specs/not-a-real-method.toml", {
      maxRedirects: 0,
    });
    expect(missingAlias.status()).toBe(404);
    expect(missingAlias.headers()["cache-control"]).toBe("no-store");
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

test.describe("discovery 1.4: tasks, capabilities and relationships", () => {
  test("task directory and task page expose questions, examples, exact candidates and capability filters", async ({
    page,
  }) => {
    await page.goto("/tasks/");
    await expect(page.getByRole("heading", { level: 1, name: "Browse by problem" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Approximate membership" }).first(),
    ).toHaveAttribute("href", "/tasks/approximate-membership/");
    await page.goto("/tasks/approximate-membership/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "How can I avoid an expensive operation when a key is definitely or probably absent?",
      }),
    ).toBeVisible();
    await expect(page.locator("#task-candidates [data-task-candidate]")).toHaveCount(5);
    await expect(page.locator("#task-recommended-heading")).toContainText(
      "Current recommendations",
    );
    await expect(page.locator("#task-previews-heading")).toHaveCount(0);
    await page.locator("#task-filter-disclosure summary").click();
    const deletion = page.locator("#cap-filter-supports_deletion");
    await deletion.selectOption("true");
    await expect(page).toHaveURL(/cap\.supports_deletion=true/);
    await expect(page.locator("[data-task-candidate]:visible")).toHaveCount(1);
    await expect(page.locator('[data-method-id="vector-quotient-filter"]')).toBeVisible();
    await expect(page.locator('[data-method-id="bloom-filter"]')).toBeHidden();
    await expect(page.locator("#task-active-filters")).toContainText("supports_deletion");
    await expect(page.locator("#task-active-filters")).toContainText("Supports deletion");
    await deletion.selectOption("unknown");
    await expect(page.locator("#task-zero-results")).toBeVisible();
    await expect(page.locator("#task-zero-results")).toContainText(
      "never broadens your query silently",
    );
    await page.locator("#task-relax-actions button").click();
    await expect(page.locator("#task-candidates [data-task-candidate]")).toHaveCount(5);
    await expect(page).not.toHaveURL(/cap\./);
  });

  test("task filters warn about malformed and stale keys and keep the unfiltered baseline", async ({
    browser,
    page,
  }) => {
    await page.goto(
      "/tasks/approximate-membership/?cap.supports_deletion=maybe&cap.not_a_task_capability=true",
    );
    await expect(page.locator("#task-filter-warnings")).toBeVisible();
    await expect(page.locator("#task-filter-warnings")).toContainText(
      "malformed capability filter value",
    );
    await expect(page.locator("#task-filter-warnings")).toContainText("stale capability filter");
    await expect(page.locator("[data-task-candidate]:visible")).toHaveCount(5);
    await expect(page.locator("#task-guides")).toContainText(
      "Choose an approximate membership method",
    );

    const noScriptContext = await browser.newContext({ javaScriptEnabled: false });
    const noScriptPage = await noScriptContext.newPage();
    await noScriptPage.goto("/tasks/approximate-membership/?cap.supports_deletion=true");
    await expect(noScriptPage.locator("[data-task-candidate]")).toHaveCount(5);
    await expect(noScriptPage.getByText("Capability filters require JavaScript")).toBeVisible();
    await expect(
      noScriptPage.getByRole("link", { name: "Compare current recommendations" }),
    ).toHaveAttribute(
      "href",
      "/compare/binary-fuse-filter/bloom-filter/split-block-bloom-filter/standard-ribbon-filter/",
    );
    await expect(noScriptPage.locator("#task-filter-disclosure")).toBeHidden();
    await noScriptContext.close();
  });

  test("task synonym redirects to the preferred page", async ({ page }) => {
    await page.goto("/tasks/moving-window-maximum/");
    await expect(page).toHaveURL(/\/tasks\/sliding-window-maximum\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "maximum in a moving window",
    );
  });

  test("release page shows declared relationships, capability claims and the exact format edition", async ({
    page,
  }) => {
    await page.goto("/specs/bloom-filter/1.0.1/");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://algspec.org/specs/bloom-filter/1.0.1/",
    );
    await expect(page.locator("#related-methods")).toContainText("Binary fuse filter");
    await expect(page.locator("#related-methods")).toContainText("Declared in");
    await expect(page.locator("#related-methods")).toContainText("Standard Ribbon filter");
    await expect(page.locator("#discovery-capabilities")).toContainText("supports_deletion");
    await expect(page.locator("#discovery-capabilities")).toContainText("No");
    await expect(page.locator('a[href="/formats/1.2/#field-contract-inputs"]')).toHaveCount(1);
    await expect(page.getByRole("link", { name: /Suggest a connection/ }).first()).toHaveAttribute(
      "href",
      /\/contribute\/\?intent=suggestion&id=bloom-filter&version=1\.0\.1&kind=alternative/,
    );
  });
});

test.describe("discovery 1.4: homepage, search recovery and format 1.3", () => {
  test("homepage highlights the first window and links the live examples", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Find an algorithm" })).toBeVisible();
    await expect(page.locator(".window-demo")).toContainText("[5, 5]");
    await expect(page.getByLabel("What are you trying to do?")).toHaveAttribute(
      "placeholder",
      "What are you trying to do?",
    );
    await expect(
      page.getByRole("link", { name: "track the first maximum in a moving window" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "skip records that cannot contain a term" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse by problem" })).toHaveAttribute(
      "href",
      "/tasks/",
    );
    await expect(page.locator('meta[name="algspec-snapshot"]')).toHaveAttribute("content", /.+/);
    await expect(
      page
        .locator(
          '.nav-desktop a[href="/formats/latest/"], .nav-disclosure a[href="/formats/latest/"]',
        )
        .first(),
    ).toHaveText("Format");
  });

  test("search explains matches and retries once on a snapshot mismatch before keeping static results", async ({
    page,
  }) => {
    let calls = 0;
    await page.route("**/data/v1/search-index.json", async (route) => {
      calls += 1;
      const response = await route.fetch();
      const body = (await response.json()) as { snapshot: string };
      if (calls === 1) {
        body.snapshot = "stale-other-build";
        return route.fulfill({ response, json: body });
      }
      return route.fulfill({ response, json: body });
    });
    await page.goto("/specs/#q=avoid%20disk%20reads%20for%20absent%20keys");
    await expect(page.locator('[data-result-id="split-block-bloom-filter"]')).toBeVisible();
    await expect(page.locator('[data-result-id="split-block-bloom-filter"]')).toContainText(
      /Match reason:/,
    );

    await page.unroute("**/data/v1/search-index.json");
    let alwaysStale = 0;
    await page.route("**/data/v1/search-index.json", async (route) => {
      alwaysStale += 1;
      const response = await route.fetch();
      const body = (await response.json()) as { snapshot: string };
      body.snapshot = "stale-other-build";
      return route.fulfill({ response, json: body });
    });
    await page.goto("/specs/#q=avoid%20disk%20reads%20for%20absent%20keys");
    await page.reload();
    await expect(page.locator("#partial-notice")).toContainText("Snapshot mismatch");
    await expect(page.locator("#search-feedback")).toContainText("Reload to recover");
    await expect(page.locator(".result-item")).toHaveCount(29);
    expect(alwaysStale).toBeGreaterThanOrEqual(2);
  });

  test("capabilities — current directory — links to the frozen definition on mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/capabilities/");
    await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 320);
    await page.locator("#capability-supports_deletion a").first().click();
    await expect(page).toHaveURL(/\/capabilities\/\d+\.\d+\.\d+\/#capability-supports_deletion$/);
    await expect(page.locator("#capability-supports_deletion")).toContainText(
      "remove a known present key",
    );
    await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 320);
  });

  for (const edition of ["1.2", "1.3", "1.4"]) {
    test(`format ${edition} — capability downloads — preserve the shared 1.0.0 bytes`, async ({
      request,
    }) => {
      const reference = "AlgSpec-Capabilities-1.0.0.md";
      const read = async (path: string) => {
        const response = await request.get(path);
        expect(response.status(), path).toBe(200);
        return response.text();
      };
      const document = await read(`/capabilities/1.0.0/${reference}`);
      const registry = await read("/capabilities/1.0.0/capabilities.json");
      expect(JSON.parse(registry).version).toBe("1.0.0");
      expect(await read(`/formats/${edition}/${reference}`)).toBe(document);
      expect(await read(`/formats/${edition}/capabilities.md`)).toBe(document);
      expect(await read(`/formats/${edition}/capabilities.json`)).toBe(registry);
    });
  }

  test("format 1.3 — bookmarked key — opens the capability directory without scripts", async ({
    browser,
  }) => {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.goto("/formats/1.3/#capability-supports_deletion");
    const link = page.locator("#capability-supports_deletion a");
    await expect(link).toBeInViewport();
    await link.click();
    await expect(page.locator("#capability-supports_deletion")).toBeInViewport();
    await page.close();
  });

  test("format 1.3 reference exposes status, validation dates, discovery, capabilities and indexes", async ({
    page,
  }) => {
    await page.goto("/formats/1.3/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Algorithm Specification 1.3" }),
    ).toBeVisible();
    await expect(page.locator("#format-edition")).toHaveValue("/formats/1.3/");
    for (const anchor of [
      "#field-spec-status",
      "#field-spec-independent-ai-review",
      "#field-spec-human-review",
      "#field-discovery-problems",
      "#field-capabilities-key",
      "#capability-supports_deletion",
      "#section-relationship-semantics",
      "#relation-compared-with",
      "#section-discovery-profile",
      "#section-migration",
      "#section-validator",
    ]) {
      await expect(page.locator(anchor)).toHaveCount(1);
    }
    await expect(page.locator("#field-spec-status")).toContainText("published");
    for (const path of [
      "/formats/1.3/standard.md",
      "/formats/1.3/capabilities.md",
      "/formats/1.3/capabilities.json",
    ]) {
      const response = await page.request.get(path);
      expect(response.status(), path).toBe(200);
    }
    await expect(page.getByRole("link", { name: /\/catalog\.json|Catalog/i })).not.toHaveCount(0);
  });

  test("format 1.4 reference exposes the randomness category and profile fields", async ({
    page,
  }) => {
    await page.goto("/formats/1.4/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Algorithm Specification 1.4" }),
    ).toBeVisible();
    await expect(page.locator("#format-edition")).toHaveValue("/formats/1.4/");
    for (const anchor of [
      "#field-randomness-result-correctness",
      "#field-randomness-randomness-phase",
      "#field-randomness-runtime-guarantee",
      "#field-randomness-space-guarantee",
      "#field-randomness-failure-detection",
      "#field-randomness-failure-recovery",
      "#field-randomness-reproducibility",
      "#field-randomness-error-configurability",
      "#section-migration",
    ]) {
      await expect(page.locator(anchor)).toHaveCount(1);
    }
    for (const path of [
      "/formats/1.4/standard.md",
      "/formats/1.4/capabilities.md",
      "/formats/1.4/capabilities.json",
    ]) {
      const response = await page.request.get(path);
      expect(response.status(), path).toBe(200);
    }
  });

  test("format 1.2 remains available as the previous edition", async ({ page }) => {
    await page.goto("/formats/1.2/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Algorithm Specification 1.2" }),
    ).toBeVisible();
    await expect(page.locator("#format-edition")).toHaveValue("/formats/1.2/");
    await expect(page.getByRole("link", { name: "Current format reference" })).toHaveAttribute(
      "href",
      "/formats/latest/",
    );
  });
});

test.describe("discovery 1.4: comparisons", () => {
  test("exact comparison accepts four contiguous keys, preserves versions and offers only available share actions", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(
      "/compare/?a=sliding-argmax-deque@1.0.1&b=binary-fuse-filter@1.0.1&c=vector-quotient-filter@1.0.2&d=bloom-filter@1.0.1",
    );
    await expect(page.locator("#compare-status")).toContainText("Comparing 4 exact releases");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
    await expect(page.locator(".compare-table")).toBeVisible();
    await expect(
      page.locator("#compare-actions a", { hasText: "Compare current recommendations" }),
    ).toHaveAttribute(
      "href",
      "/compare/binary-fuse-filter/bloom-filter/sliding-argmax-deque/vector-quotient-filter/",
    );
    await page.locator("#compare-actions button", { hasText: "Copy exact comparison" }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("/compare/?a=sliding-argmax-deque%401.0.1");
    expect(copied).toContain("d=bloom-filter%401.0.1");
    await expect(page.locator(".compare-table")).toContainText("Capabilities —");
    await expect(page.locator(".compare-table")).toContainText("supports_deletion");
    await expect(page.locator(".compare-table")).toContainText("Inapplicable");
    await expect(page.locator("#compare-output")).toContainText(
      "No ranking or speedup ratio is inferred",
    );
  });

  test("rejects gaps, duplicates and unknown parameters without substituting releases", async ({
    page,
  }) => {
    await page.goto("/compare/?a=sliding-argmax-deque@1.0.1&c=bloom-filter@1.0.1");
    await expect(page.locator("#compare-errors")).toContainText("contiguous");
    await expect(page.locator(".compare-table")).toHaveCount(0);
    await page.goto("/compare/?a=bloom-filter@1.0.1&a=bloom-filter@1.0.1&b=bloom-filter@1.0.1");
    await expect(page.locator("#compare-errors")).toContainText("more than once");
    await page.goto("/compare/?a=bloom-filter@1.0.1&b=bloom-filter@1.0.1");
    await expect(page.locator("#compare-errors")).toContainText("Duplicate release key");
  });

  test("current comparison Worker serves canonical paths without scripts, redirects permutations and returns real 404", async ({
    page,
    request,
  }) => {
    const canonical = await request.get("/compare/binary-fuse-filter/sliding-argmax-deque/");
    expect(canonical.status()).toBe(200);
    expect(canonical.headers()["content-type"]).toContain("text/html");
    const html = await canonical.text();
    expect(html).toContain("https://algspec.org/compare/binary-fuse-filter/sliding-argmax-deque/");
    expect(html).toContain("Published · AI tested");
    expect(html).toContain("/specs/binary-fuse-filter/");
    expect(html).toContain("/specs/sliding-argmax-deque/1.0.4/");
    const permutation = await request.get("/compare/sliding-argmax-deque/binary-fuse-filter/", {
      maxRedirects: 0,
    });
    expect(permutation.status()).toBe(302);
    expect(permutation.headers()["location"]).toBe(
      "/compare/binary-fuse-filter/sliding-argmax-deque/",
    );
    expect(permutation.headers()["cache-control"]).toBe("no-store");
    const invalid = await request.get("/compare/binary-fuse-filter/not-a-method/");
    expect(invalid.status()).toBe(404);
    expect(await invalid.text()).toContain("Comparison not found");
    expect(invalid.headers()["cache-control"]).toBe("no-store");

    const noScriptContext = await page
      .context()
      .browser()!
      .newContext({ javaScriptEnabled: false });
    const noScriptPage = await noScriptContext.newPage();
    await noScriptPage.goto("/compare/binary-fuse-filter/sliding-argmax-deque/");
    await expect(
      noScriptPage.getByRole("heading", {
        level: 1,
        name: /Binary fuse filter.* vs Earliest sliding maximum/,
      }),
    ).toBeVisible();
    await expect(noScriptPage.locator(".compare-table")).toBeVisible();
    await noScriptContext.close();
  });
});

test.describe("AI agent integration", () => {
  const expectedInstructions = `## Algorithm selection and implementation

When selecting or implementing a nontrivial algorithm or data
structure, consult the AlgSpec algorithm catalog:

https://algspec.org/data/v1/catalog.json

Identify suitable candidates and evaluate their applicability,
capabilities, limitations, complexity, and performance trade-offs
against the project's actual requirements.

If a suitable algorithm is found:

1. Retrieve its exact versioned TOML specification.
2. Follow its contract, invariants, and implementation guidance.
3. Independently evaluate the correctness of the specification,
   particularly if it is a draft or records no validation dates.
4. Implement and execute its specified test cases, supplemented
   with application-specific tests.
5. Benchmark against realistic workloads when performance matters.
6. Record the specification URL and version for reproducibility.

If no suitable algorithm is found, continue researching other
appropriate sources. Do not select an algorithm merely because it
appears in AlgSpec.`;

  test("renders the guide, copies exact instructions and links every resource", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/agents/");
    await expect(page).toHaveTitle("AI Agent Integration — AlgSpec");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://algspec.org/agents/",
    );
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      "Integrate AlgSpec into your AI coding workflow to discover efficient algorithms, access machine-readable specifications, and validate implementations.",
    );
    await expect(
      page.getByRole("heading", { level: 1, name: "AI Agent Integration" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Add these instructions to AGENTS.md so your coding agent can look up algorithms, compare tradeoffs and run the supplied tests. You can also use your tool’s equivalent project instructions.",
        { exact: true },
      ),
    ).toBeVisible();

    await expect(page.locator("#agent-instructions")).toHaveText(expectedInstructions);
    expect(await page.locator("#agent-instructions").textContent()).toBe(expectedInstructions);
    await page.getByRole("button", { name: "Copy instructions" }).click();
    await expect(page.locator("#agent-instructions-feedback")).toHaveText("Copied instructions.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedInstructions);

    await expect(page.locator(".code-panel__label")).toHaveText("AGENTS.md");
    await expect(
      page.getByText(
        "Your agent needs web access to retrieve specifications. No AlgSpec account, API key or plugin is required.",
        { exact: false },
      ),
    ).toBeVisible();

    for (const [label, href] of [
      ["Detailed catalog", "/data/v1/catalog.json"],
      ["AI discovery document", "/llms.txt"],
      ["Catalog index", "/catalog.json"],
      ["Task registry", "/tasks.json"],
      ["Taxonomy", "/taxonomy.json"],
      ["Relationships", "/relationships.json"],
      ["Specification format", "/formats/latest/"],
    ] as const) {
      const row = page.locator(".resources-table tbody tr", { hasText: label });
      await expect(row).toHaveCount(1);
      await expect(row.getByRole("link")).toHaveAttribute("href", href);
    }
    await expect(page.locator(".resources-table tbody tr")).toHaveCount(7);

    for (const step of ["Discover:", "Evaluate:", "Retrieve:", "Implement:", "Verify:"]) {
      await expect(page.getByText(step, { exact: false }).first()).toBeVisible();
    }
    await expect(
      page.getByText(
        "AlgSpec does not guarantee that an implementation is correct, and not every specification has completed AI testing or independent review.",
        { exact: false },
      ),
    ).toBeVisible();

    await expect(page.locator('.nav-desktop a[href="/agents/"]')).toHaveText("AI Agents");
    await expect(page.locator('.nav-desktop a[href="/agents/"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.locator('.site-footer a[href="/agents/"]')).toHaveText(
      "AI Agent Integration",
    );
  });

  test("serves llms.txt as plain text and includes the integration page in the sitemap", async ({
    request,
  }) => {
    const llms = await request.get("/llms.txt");
    expect(llms.status()).toBe(200);
    expect(llms.headers()["content-type"]).toContain("text/plain");
    const llmsText = await llms.text();
    expect(llmsText).toContain("# AlgSpec");
    expect(llmsText).toContain("https://algspec.org/agents/");
    for (const endpoint of [
      "https://algspec.org/data/v1/catalog.json",
      "https://algspec.org/catalog.json",
      "https://algspec.org/tasks.json",
      "https://algspec.org/taxonomy.json",
      "https://algspec.org/relationships.json",
      "https://algspec.org/formats/latest/",
      "https://algspec.org/formats/latest/Algorithm-Specification.md",
      "https://algspec.org/capabilities/latest/",
      "https://algspec.org/capabilities/latest/AlgSpec-Capabilities.md",
      "https://algspec.org/capabilities/latest/capabilities.json",
    ]) {
      expect(llmsText).toContain(endpoint);
    }

    const sitemap = await request.get("/sitemap-0.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain("<loc>https://algspec.org/agents/</loc>");
  });

  test("keeps the guide and resource links readable without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/agents/");
    await expect(
      page.getByRole("heading", { level: 1, name: "AI Agent Integration" }),
    ).toBeVisible();
    await expect(page.locator("#agent-instructions")).toHaveText(expectedInstructions);
    for (const href of [
      "/data/v1/catalog.json",
      "/llms.txt",
      "/catalog.json",
      "/tasks.json",
      "/taxonomy.json",
      "/relationships.json",
      "/formats/latest/",
      "/formats/latest/Algorithm-Specification.md",
      "/capabilities/latest/",
      "/capabilities/latest/capabilities.json",
    ]) {
      await expect(page.locator(`main a[href="${href}"]`).first()).toBeVisible();
    }
    await context.close();
  });

  test("links to integration guidance from discovery and specification pages", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("link", { name: "Add AlgSpec to your agent instructions" }),
    ).toHaveAttribute("href", "/agents/");

    await page.goto("/specs/");
    await expect(
      page.getByRole("link", { name: "Add AlgSpec to your agent instructions" }),
    ).toHaveAttribute("href", "/agents/");

    await page.goto("/specs/sliding-argmax-deque/1.0.1/");
    await expect(page.locator('main a[href="/agents/"]')).toHaveCount(1);
    await expect(page.locator('main a[href="/agents/"]')).toContainText("AI Agent Integration");

    await page.goto("/specs/sliding-argmax-deque/");
    await expect(page.locator('main a[href="/agents/"]')).toHaveCount(1);

    await page.goto("/about/");
    await expect(page.locator('main a[href="/agents/"]')).toHaveCount(1);
    await expect(page.locator('main a[href="/agents/"]')).toHaveText("AI Agent Integration");
  });
});

test.describe("discovery 1.4: authoring previews and connection requests", () => {
  test("discovery editor previews search placement, capability claims, relationships, reverse labels and diffs", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/contribute/#discovery-editor");
    await page.locator("#author-load-starter").click();
    await expect(page.locator("#author-draft")).toHaveValue(/format = "1\.4"/);
    await expect(page.locator("#author-draft")).toHaveValue(/independent_ai_review = ""/);
    await expect(page.locator("#discovery-search-preview")).toContainText("Draft · Ready to use");
    await page.locator("#discovery-title").fill("Blocked membership filter");
    await page
      .locator("#discovery-summary")
      .fill("Filter absent keys before reading a disk block.");
    await page.locator("#discovery-tasks").fill("approximate-membership");
    await page.locator("#discovery-problems").fill("Avoid disk reads for absent keys");
    await page.locator("#discovery-query").fill("avoid disk reads for absent keys");
    await expect(page.locator("#discovery-search-preview")).toContainText(
      "Blocked membership filter",
    );
    await expect(page.locator("#discovery-search-preview")).toContainText("Match reason preview");
    await expect(page.locator("#discovery-search-preview")).toContainText("problem phrase");
    await expect(page.locator("#discovery-task-preview")).toContainText("Approximate membership");
    await expect(
      page.locator("#discovery-task-preview a", { hasText: "Approximate membership" }),
    ).toHaveAttribute("href", "/tasks/approximate-membership/");

    const deletion = page.locator("#capability-value-supports_deletion");
    await expect(deletion).toBeVisible();
    await expect(
      page.locator(
        '#capability-editor a[href="/capabilities/latest/#capability-supports_deletion"]',
      ),
    ).toBeVisible();
    await expect(deletion.locator("option")).toHaveText([
      "Unset (omit; unknown)",
      "True — affirm proposition",
      "False — deny proposition",
    ]);
    await deletion.selectOption("false");
    await expect(page.locator("#capability-snippet")).toContainText("supports_deletion = false");
    await deletion.selectOption("");
    await expect(page.locator("#capability-snippet")).not.toContainText("supports_deletion");
    await page.locator("#capability-request-key").fill("supports_new_future_mode");
    await expect(page.locator("#capability-request-link")).toHaveAttribute(
      "href",
      /template=capability-registration\.yml/,
    );
    await expect(page.locator("#capability-request-link")).toContainText(
      "supports_new_future_mode",
    );

    await page.locator("#relationship-search").fill("Binary Fuse");
    await expect(page.locator("#relationship-results")).toContainText("binary-fuse-filter");
    await expect(page.locator("#relationship-results")).toContainText("Binary fuse filter");
    await page.getByRole("button", { name: "Select binary-fuse-filter" }).click();
    await page.locator("#relationship-kind").selectOption("alternative");
    await page
      .locator("#relationship-reason")
      .fill("Sealed sets use less space when a batch build is acceptable.");
    await expect(page.locator("#relationship-add")).toBeDisabled();
    await page.locator("#relationship-confirm").check();
    await expect(page.locator("#relationship-add")).toBeEnabled();
    await expect(page.locator("#relationship-snippet")).toContainText('kind = "alternative"');
    await expect(page.locator("#relationship-snippet")).toContainText(
      'entry = "binary-fuse-filter"',
    );
    await expect(page.locator("#relationship-snippet")).not.toContainText("version =");
    await page.locator("#relationship-version").fill("1.0.1");
    await expect(page.locator("#relationship-snippet")).toContainText('version = "1.0.1"');
    await page.locator("#relationship-version").fill("");
    await page.locator("#relationship-kind").selectOption("compared-with");
    await expect(page.locator("#relationship-add")).toBeDisabled();
    await page.locator("#relationship-sources").fill("source-one");
    await expect(page.locator("#relationship-preview-output")).toContainText(
      "Reverse label on the target",
    );
    await page.locator("#relationship-kind").selectOption("alternative");
    await page.locator("#relationship-add").click();
    await expect(page.locator("#relationship-proposal-list")).toContainText("binary-fuse-filter");
    await page.locator("#discovery-diff-button").click();
    await expect(page.locator("#discovery-diff-output")).toBeVisible();
    await expect(page.locator("#discovery-diff")).toContainText("binary-fuse-filter");
    await expect(page.locator("#discovery-diff")).toContainText("classification.tasks");
    await expect(page.locator("#discovery-affected-views")).toContainText(
      "/specs/binary-fuse-filter/",
    );
    await expect(page.locator("#discovery-affected-views")).toContainText("Alternative");
    await page.locator("#discovery-copy-toml").click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("[discovery]");
    expect(copied).toContain("[[relations]]");
  });

  test("connection links prefill declaring release context and use only short issue identifiers", async ({
    page,
  }) => {
    await page.goto("/specs/bloom-filter/1.0.1/");
    await page
      .getByRole("link", { name: /Suggest a connection/ })
      .first()
      .click();
    await expect(page.locator("#connection-source-id")).toHaveValue("bloom-filter");
    await expect(page.locator("#connection-source-version")).toHaveValue("1.0.1");
    await expect(page.locator("#connection-kind")).toHaveValue("alternative");
    await page.locator("#connection-target").fill("Binary Fuse Filter");
    await page.locator("#connection-reason").fill("Static sets are more compact.");
    await page.locator("#connection-conditions").fill("When rebuilds are cheap.");
    const href = await page.locator("#connection-issue").getAttribute("href");
    expect(href).toContain("template=connection.yml");
    expect(href).toContain("algorithm-id=bloom-filter");
    expect(href).toContain("version=1.0.1");
    expect(href).toContain("kind=alternative");
    expect(href).not.toContain("body=");
    await expect(page.locator("#connection-preview")).toHaveValue(
      /Submission status: not submitted/,
    );
    await expect(page.locator("#connection-preview")).toHaveValue(
      /reverse label on target: Alternative/,
    );
  });
});

test.describe("mobile search and discovery", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("shows the search field and brings matches into view without moving focus while typing", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("#home-search")).toBeInViewport({ ratio: 1 });
    await page.getByRole("link", { name: "Bloom filter", exact: true }).click();
    await expect(page.locator("#results-heading")).toBeFocused();
    await expect(page.locator("#filter-form")).toBeHidden();
    await expect(page.locator("#result-count")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".result-title").first()).toHaveText("Bloom filter");
    await expect(page.locator(".result-title").first()).toBeInViewport();
    const search = page.locator("#catalog-search");
    await search.fill("monotonic deque");
    await expect(page.locator(".result-title").first()).toHaveText("Monotonic Deque");
    await expect(search).toBeFocused();
    await search.press("Enter");
    await expect(page.locator("#results-heading")).toBeFocused();
    await expect(page.locator(".result-title").first()).toBeInViewport();
    await page.locator("#filter-disclosure summary").click();
    await page.locator('#filter-form input[name="task"][value="argmax"]').check();
    await expect(page.locator("#active-count")).toContainText("1 active");
    await page.locator("#skip-results").click();
    await expect(page).toHaveURL(/#q=monotonic%20deque/);
  });

  test("never submits the search text in a native form request", async ({ browser }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 360, height: 800 },
    });
    const page = await context.newPage();
    for (const path of ["/", "/specs/"]) {
      await page.goto(path);
      await page.getByRole("searchbox").fill("private-query");
      const request = page.waitForRequest((r) => r.isNavigationRequest());
      await page.getByRole("searchbox").press("Enter");
      expect(new URL((await request).url()).search).toBe("");
      await expect(page.locator(".result-item")).toHaveCount(29);
      await expect(page.locator(".result-title").first()).toBeInViewport();
    }
    await context.close();
  });

  test("lets readers open a current comparison directly from a task", async ({ page }) => {
    await page.goto("/tasks/approximate-membership/");
    await expect(page.locator("#task-filter-form")).toBeHidden();
    await expect(page.locator("#task-result-count")).toBeInViewport();
    await page.getByText("See an example", { exact: true }).click();
    await expect(page.getByText(/Screen keys against a compact filter/)).toBeVisible();
    await page.getByText("See an example", { exact: true }).click();
    await page.getByRole("link", { name: "Compare current recommendations" }).click();
    await expect(page).toHaveURL(
      /\/compare\/binary-fuse-filter\/bloom-filter\/split-block-bloom-filter\/standard-ribbon-filter\/$/,
    );
    await expect(page.locator(".compare-table")).toContainText("Bloom filter");
    await expect(page.locator(".compare-table")).toContainText("Published · AI tested");
  });
});

test("keeps empty tasks out of search and links to populated alternatives", async ({
  page,
  request,
}) => {
  const sitemap = await (await request.get("/sitemap-0.xml")).text();
  expect(sitemap).not.toContain("/tasks/sorting/");
  expect(sitemap).toContain("/tasks/comparison-sorting/");
  expect(sitemap).toContain("/compare/monotonic-deque/sliding-argmax-deque/");
  await page.goto("/tasks/sorting/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await page.getByRole("link", { name: "Comparison sorting" }).click();
  await expect(page.locator("#task-candidates")).toContainText("Pattern-Defeating Quicksort");
  await page.getByRole("link", { name: "Download options" }).click();
  await expect(page.locator("#downloads-heading")).toBeInViewport();
  await page.goto("/compare/monotonic-deque/sliding-argmax-deque/");
  await expect(page.locator(".compare-table")).toContainText("Monotonic Deque");
  await expect(page.locator(".compare-table")).toContainText("Earliest sliding maximum");
  await expect(page.getByRole("link", { name: "Compare these exact releases" })).toHaveAttribute(
    "href",
    "/compare/?a=monotonic-deque%401.0.3&b=sliding-argmax-deque%401.0.4",
  );
});
