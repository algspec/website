// Verifies the staged deployment against the manifest and snapshot, then optionally promotes it to dist/.
// Not responsible for building pages, uploading to Cloudflare or holding credentials.
// Runs inside scripts/build.ts and can be invoked directly to re-verify a staged build.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Snapshot } from "../src/lib/types.ts";

interface GeneratedGuide {
  slug: string;
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function walk(directory: string, base = directory): string[] {
  if (!existsSync(directory)) return [];
  const result: string[] = [];
  for (const entry of readdirSync(directory)) {
    const absolute = join(directory, entry);
    if (statSync(absolute).isDirectory()) result.push(...walk(absolute, base));
    else result.push(relative(base, absolute).replaceAll("\\", "/"));
  }
  return result.sort();
}

function requireFile(root: string, relativePath: string, problems: string[]): string {
  const absolute = resolve(root, relativePath);
  if (!existsSync(absolute) || !statSync(absolute).isFile()) {
    problems.push(`Missing required output: ${relativePath}`);
    return "";
  }
  return readFileSync(absolute, "utf8");
}

function hashDirectory(root: string): string {
  const hash = createHash("sha256");
  for (const path of walk(root)) {
    hash.update(path);
    hash.update("\0");
    hash.update(readFileSync(join(root, path)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

export interface VerificationResult {
  summary: {
    specsCommit: string;
    snapshotSchema: number;
    files: number;
    artifactDigest: string;
    htmlPagesChecked: number;
  };
}

export function verifyBuild(input: {
  websiteRoot: string;
  snapshot: Snapshot;
  staging: string;
  generated?: string;
}): VerificationResult {
  const { websiteRoot, snapshot, staging } = input;
  const generated = input.generated ?? join(websiteRoot, "build", "generated");
  const problems: string[] = [];
  if (!existsSync(staging)) throw new Error(`Staging directory does not exist: ${staging}`);

  for (const path of [
    "index.html",
    "specs/index.html",
    "formats/1.0/index.html",
    "formats/1.1/index.html",
    "compare/index.html",
    "contribute/index.html",
    "needs/index.html",
    "about/index.html",
    "editorial-policy/index.html",
    "corrections/index.html",
    "contact/index.html",
    "licensing/index.html",
    "privacy/index.html",
    "404.html",
    "rss.xml",
    "data/v1/catalog.json",
    "data/v1/search-index.json",
    "templates/starter.toml",
    "templates/example.toml",
    "formats/1.0/standard.md",
    "formats/1.1/standard.md",
  ]) {
    requireFile(staging, path, problems);
  }
  for (const forbidden of ["posts", "tags", "archives", "search", "pagefind"]) {
    if (existsSync(join(staging, forbidden)))
      problems.push(`Forbidden leftover route or bundle exists: ${forbidden}/`);
  }

  const canonicalChecks: Array<{ file: string; expectedPath: string }> = [
    { file: "index.html", expectedPath: "/" },
    { file: "specs/index.html", expectedPath: "/specs/" },
    { file: "formats/1.0/index.html", expectedPath: "/formats/1.0/" },
    { file: "formats/1.1/index.html", expectedPath: "/formats/1.1/" },
    { file: "compare/index.html", expectedPath: "/compare/" },
    { file: "contribute/index.html", expectedPath: "/contribute/" },
    { file: "needs/index.html", expectedPath: "/needs/" },
    { file: "about/index.html", expectedPath: "/about/" },
    { file: "editorial-policy/index.html", expectedPath: "/editorial-policy/" },
    { file: "corrections/index.html", expectedPath: "/corrections/" },
    { file: "contact/index.html", expectedPath: "/contact/" },
    { file: "licensing/index.html", expectedPath: "/licensing/" },
    { file: "privacy/index.html", expectedPath: "/privacy/" },
    { file: "404.html", expectedPath: "/404.html" },
  ];
  for (const catalog of snapshot.catalog) {
    canonicalChecks.push({
      file: `specs/${catalog.id}/index.html`,
      expectedPath: `/specs/${catalog.id}/`,
    });
  }
  for (const release of snapshot.releases) {
    canonicalChecks.push({
      file: `specs/${release.id}/${release.version}/index.html`,
      expectedPath: `/specs/${release.id}/${release.version}/`,
    });
    requireFile(staging, `specs/${release.id}/${release.version}/spec.md`, problems);
    const tomlPath = release.tomlPath.replace(/^\/+/, "");
    const absolute = resolve(staging, tomlPath);
    if (!existsSync(absolute)) {
      problems.push(`Missing versioned TOML: ${tomlPath}`);
    } else {
      const bytes = readFileSync(absolute);
      if (sha256(bytes) !== release.sha256 || bytes.length !== release.bytes) {
        problems.push(`Versioned TOML digest or size mismatch: ${tomlPath}`);
      }
    }
    requireFile(staging, `data/v1/${release.id}/${release.version}.json`, problems);
    if (release.document.cases && release.document.cases.length > 0) {
      requireFile(staging, `specs/${release.id}/${release.version}/cases.jsonl`, problems);
    }
  }
  if (existsSync(join(generated, "guides"))) {
    for (const entry of readdirSync(join(generated, "guides"))) {
      if (!entry.endsWith(".json")) continue;
      const guide = JSON.parse(
        readFileSync(join(generated, "guides", entry), "utf8"),
      ) as GeneratedGuide;
      canonicalChecks.push({
        file: `problems/${guide.slug}/index.html`,
        expectedPath: `/problems/${guide.slug}/`,
      });
    }
  }

  for (const check of canonicalChecks) {
    const html = requireFile(staging, check.file, problems);
    if (!html) continue;
    const expected = `https://algspec.org${check.expectedPath}`;
    const match = /<link\s+rel="canonical"\s+href="([^"]+)"/i.exec(html);
    if (!match) problems.push(`Missing canonical link in ${check.file}`);
    else if (match[1] !== expected)
      problems.push(`Canonical mismatch in ${check.file}: expected ${expected}, found ${match[1]}`);
    if (/satnaing|astro-paper-v\d|astro-paper/i.test(html))
      problems.push(`Theme-author or sample-theme content leaked into ${check.file}`);
  }

  const manifest = JSON.parse(readFileSync(join(generated, "artifact-manifest.json"), "utf8")) as {
    headerRuleCount: number;
    staticHeaderRuleCount: number;
    headerRuleLimit: number;
    usesWorker: boolean;
    hasRecommendation: boolean;
  };
  const workerPath = join(staging, "_worker.js");
  const headers = existsSync(join(staging, "_headers"))
    ? readFileSync(join(staging, "_headers"), "utf8")
    : "";
  const worker = existsSync(workerPath) ? readFileSync(workerPath, "utf8") : "";
  if (existsSync(join(staging, "_redirects"))) {
    problems.push(
      "Unexpected _redirects file: TOML aliases are handled by one Worker or exact static headers, not competing handlers.",
    );
  }
  if (
    (manifest.hasRecommendation || manifest.staticHeaderRuleCount > manifest.headerRuleLimit) &&
    !existsSync(workerPath)
  ) {
    problems.push(
      "A recommendation or static header-rule overflow requires the exact-lookup Worker.",
    );
  }
  if (!manifest.usesWorker && manifest.staticHeaderRuleCount > manifest.headerRuleLimit) {
    problems.push("Static header rule limit exceeded without a Worker fallback.");
  }
  if (
    manifest.usesWorker &&
    manifest.staticHeaderRuleCount <= manifest.headerRuleLimit &&
    !manifest.hasRecommendation
  ) {
    problems.push("Worker generated without a recommendation or rule-limit reason.");
  }
  for (const catalog of snapshot.catalog) {
    if (manifest.usesWorker) {
      if (catalog.aliasTarget) {
        if (!worker.includes(catalog.aliasPath) || !worker.includes(catalog.aliasTarget))
          problems.push(`Worker lacks alias mapping for ${catalog.id}.`);
      } else if (!worker.includes("No current recommendation exists for this algorithm.")) {
        problems.push("Worker lacks the missing-recommendation 404 response.");
      }
    } else if (catalog.aliasTarget) {
      problems.push(
        `Unrecommended static mode cannot serve alias redirect for ${catalog.id} with no-store.`,
      );
    } else {
      const block = `${catalog.aliasPath}\n  Cache-Control: no-store`;
      if (!headers.includes(block))
        problems.push(
          `Missing static no-store header rule for unrecommended alias ${catalog.aliasPath}`,
        );
    }
  }
  for (const release of snapshot.releases) {
    if (!manifest.usesWorker) {
      if (!headers.includes(`${release.tomlPath}\n`))
        problems.push(`Missing header rule for ${release.tomlPath}`);
    } else if (!worker.includes(release.tomlPath) || !worker.includes(release.fileName)) {
      problems.push(`Worker lacks pinned-file mapping for ${release.tomlPath}`);
    }
  }

  // Check that generated relative artifact references resolve inside the staged output.
  for (const fileName of walk(staging).filter((path) => path.endsWith(".html"))) {
    const html = readFileSync(join(staging, fileName), "utf8");
    const references = [...html.matchAll(/(?:href|src)="(\/[^"#?]*)(?:[?#][^"]*)?"/g)].map(
      (match) => match[1] ?? "",
    );
    for (const reference of new Set(references)) {
      if (reference.length === 0) continue;
      const alias = snapshot.catalog.find((record) => record.aliasPath === reference);
      if (alias) {
        // Unversioned download aliases are served by redirect rules or the Worker, never as static files.
        if (!alias.aliasTarget)
          problems.push(`Link to unrecommended rolling download in ${fileName}: ${reference}`);
        continue;
      }
      if (
        reference.startsWith("/_astro/") ||
        reference.endsWith(".toml") ||
        reference === "/rss.xml" ||
        reference === "/sitemap-index.xml" ||
        reference.startsWith("/sitemap")
      ) {
        const candidate =
          reference === "/rss.xml" ||
          reference === "/sitemap-index.xml" ||
          reference.startsWith("/sitemap")
            ? resolve(staging, reference.slice(1))
            : resolve(staging, reference.slice(1));
        if (!existsSync(candidate))
          problems.push(`Broken static reference in ${fileName}: ${reference}`);
        continue;
      }
      const candidate = reference.endsWith("/")
        ? resolve(staging, reference.slice(1), "index.html")
        : resolve(staging, reference.slice(1));
      const root = resolve(staging);
      if (!candidate.startsWith(`${root}${sep}`)) {
        problems.push(`Reference escapes staging in ${fileName}: ${reference}`);
      } else if (!existsSync(candidate)) {
        problems.push(`Broken internal link in ${fileName}: ${reference}`);
      }
    }
  }

  if (problems.length > 0) {
    const unique = [...new Set(problems)];
    throw new Error(
      `Output verification failed with ${unique.length} problem(s):\n- ${unique.join("\n- ")}`,
    );
  }

  const allFiles = walk(staging);
  return {
    summary: {
      specsCommit: snapshot.specsCommit,
      snapshotSchema: snapshot.schemaVersion,
      files: allFiles.length,
      artifactDigest: hashDirectory(staging),
      htmlPagesChecked: canonicalChecks.length,
    },
  };
}

function resolvedWebsiteCommit(websiteRoot: string): string {
  try {
    const commit = execFileSync("git", ["-C", websiteRoot, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    if (/^[0-9a-f]{40}$/.test(commit)) return commit;
  } catch {
    // A source archive without git history falls back to the CI identity.
  }
  return process.env.GITHUB_SHA ?? "local";
}

export function promoteStaging(
  staging: string,
  dist: string,
  websiteRoot: string,
  snapshot: Snapshot,
  summary: VerificationResult["summary"],
): void {
  rmSync(dist, { recursive: true, force: true });
  cpSync(staging, dist, { recursive: true });
  mkdirSync(join(websiteRoot, "build"), { recursive: true });
  writeFileSync(
    join(websiteRoot, "build", "deployment-manifest.json"),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        specsCommit: snapshot.specsCommit,
        websiteCommit: resolvedWebsiteCommit(websiteRoot),
        snapshotSchema: snapshot.schemaVersion,
        validatorVersion: snapshot.validatorVersion,
        headerRuleMode: existsSync(join(dist, "_worker.js")) ? "pages-worker" : "static-headers",
        files: summary.files,
        artifactDigest: summary.artifactDigest,
        releaseHashes: Object.fromEntries(
          snapshot.releases.map((release) => [`${release.id}@${release.version}`, release.sha256]),
        ),
      },
      null,
      2,
    )}\n`,
  );
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const snapshot = JSON.parse(
    readFileSync(join(websiteRoot, "build", "snapshot", "snapshot.json"), "utf8"),
  ) as Snapshot;
  const staging = join(websiteRoot, "build", "staging");
  const result = verifyBuild({ websiteRoot, snapshot, staging });
  promoteStaging(staging, join(websiteRoot, "dist"), websiteRoot, snapshot, result.summary);
  console.log(
    `Verified and promoted ${result.summary.files} files to dist/. Artifact digest: ${result.summary.artifactDigest}`,
  );
}
