// Pins explicit edition selection and rejects inconsistent inputs at the website build boundary.
// Browser tests cover HTTP response semantics against the assembled Worker.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { readEditionRedirects } from "../../scripts/lib/edition-redirects.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "algspec-editions-"));
  mkdirSync(join(root, "formats/latest"), { recursive: true });
  mkdirSync(join(root, "capabilities/latest"), { recursive: true });
  for (const path of [
    "formats/1.2/Algorithm-Specification-1.2.md",
    "formats/1.3/Algorithm-Specification-1.3.md",
    "capabilities/1.4.2/AlgSpec-Capabilities-1.4.2.md",
    "capabilities/1.4.2/capabilities.json",
    "capabilities/2.0.0/capabilities.json",
  ]) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), "");
  }
  symlinkSync(
    "../1.4.2/AlgSpec-Capabilities-1.4.2.md",
    join(root, "capabilities/latest/AlgSpec-Capabilities.md"),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function select(format: string, registry: string) {
  symlinkSync(format, join(root, "formats/latest/Algorithm-Specification.md"));
  symlinkSync(registry, join(root, "capabilities/latest/capabilities.json"));
}

it("edition redirects — higher versions exist — follows only explicitly selected files", () => {
  select("../1.2/Algorithm-Specification-1.2.md", "../1.4.2/capabilities.json");
  expect(readEditionRedirects(root)).toEqual({
    "/formats/latest/": "/formats/1.2/",
    "/formats/latest/Algorithm-Specification.md": "/formats/1.2/standard.md",
    "/capabilities/latest/": "/capabilities/1.4.2/",
    "/capabilities/latest/AlgSpec-Capabilities.md":
      "/capabilities/1.4.2/AlgSpec-Capabilities-1.4.2.md",
    "/capabilities/latest/capabilities.json": "/capabilities/1.4.2/capabilities.json",
  });
});

it("edition redirects — mixed capability editions — stops the build", () => {
  select("../1.2/Algorithm-Specification-1.2.md", "../2.0.0/capabilities.json");
  expect(() => readEditionRedirects(root)).toThrow(/Capability editions disagree/);
});

it.each([
  ["missing", "../9.9/Algorithm-Specification-9.9.md"],
  ["misnamed", "../1.2/Algorithm-Specification-1.3.md"],
  ["outside the format directory", "../../1.2/Algorithm-Specification-1.2.md"],
])("edition redirects — %s format — stops the build", (_, target) => {
  select(target, "../1.4.2/capabilities.json");
  expect(() => readEditionRedirects(root)).toThrow();
});
