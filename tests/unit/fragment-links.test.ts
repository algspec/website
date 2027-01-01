// Pins offline resolution of documentation fragments during staging verification.
// HTTP redirects and browser scrolling are covered by Playwright.
import { expect, it } from "vitest";
import { fragmentProblems, latestDocumentationLinks } from "../../scripts/lib/fragment-links.ts";

const redirects = {
  "/formats/latest/": "/formats/1.3/",
  "/capabilities/latest/": "/capabilities/1.0.0/",
};
const pages = new Map([
  ["/formats/1.2/", new Set(["old-field"])],
  ["/formats/1.3/", new Set(["field-spec-id"])],
  ["/capabilities/1.0.0/", new Set(["capability-supports_deletion"])],
]);

it("fragment checks — old field exists only in a previous edition — reports the source and selected page", () => {
  const link = {
    source: "contribute/index.html",
    target: "/formats/latest/",
    fragment: "old-field",
  };
  expect(fragmentProblems([link], pages, redirects)).toEqual([
    "Broken anchor in contribute/index.html: /formats/latest/#old-field (resolved to /formats/1.3/)",
  ]);
});

it("fragment checks — a selected page is absent — fails even without a set of IDs", () => {
  const link = {
    source: "guide.md",
    target: "/capabilities/latest/",
    fragment: "capability-supports_deletion",
  };
  expect(fragmentProblems([link], new Map(), redirects)).toHaveLength(1);
});

it("fragment checks — pinned and selected links coexist — uses the matching page for each", () => {
  const links = [
    { source: "fields", target: "/formats/1.2/", fragment: "old-field" },
    { source: "fields", target: "/formats/latest/", fragment: "field-spec-id" },
    { source: "editor", target: "/capabilities/latest/", fragment: "capability-supports_deletion" },
  ];
  expect(fragmentProblems(links, pages, redirects)).toEqual([]);
});

it("authoring Markdown — latest links — checks internal paths and absolute AlgSpec links only", () => {
  const content =
    "[a](https://algspec.org/formats/latest/#field-spec-id) [b](/capabilities/latest/?q=1#missing) [c](https://example.org/formats/latest/#other)";
  const links = latestDocumentationLinks("templates/README.md", content);
  expect(fragmentProblems(links, pages, redirects)).toEqual([
    "Broken anchor in templates/README.md: /capabilities/latest/#missing (resolved to /capabilities/1.0.0/)",
  ]);
});
