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
import { fragmentProblems, type FragmentLink } from "./lib/fragment-links.ts";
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
    "agents/index.html",
    "llms.txt",
    "specs/index.html",
    "capabilities/index.html",
    "capabilities/1.0.0/index.html",
    "capabilities/1.0.0/AlgSpec-Capabilities-1.0.0.md",
    "capabilities/1.0.0/capabilities.json",
    "formats/1.0/index.html",
    "formats/1.1/index.html",
    "formats/1.2/index.html",
    "formats/1.3/index.html",
    "formats/1.4/index.html",
    "categories/randomized-and-probabilistic-algorithms/index.html",
    "tasks/index.html",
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
    "data/v1/compare-manifest.json",
    "data/v1/curated-comparisons.json",
    "catalog.json",
    "relationships.json",
    "tasks.json",
    "taxonomy.json",
    "_worker.js",
    "templates/starter.toml",
    "templates/example.toml",
    "formats/1.0/standard.md",
    "formats/1.1/standard.md",
    "formats/1.2/standard.md",
    "formats/1.2/capabilities.md",
    "formats/1.2/AlgSpec-Capabilities-1.0.0.md",
    "formats/1.2/capabilities.json",
    "formats/1.3/standard.md",
    "formats/1.3/capabilities.md",
    "formats/1.3/AlgSpec-Capabilities-1.0.0.md",
    "formats/1.3/capabilities.json",
    "formats/1.4/standard.md",
    "formats/1.4/capabilities.md",
    "formats/1.4/AlgSpec-Capabilities-1.0.0.md",
    "formats/1.4/capabilities.json",
  ]) {
    requireFile(staging, path, problems);
  }
  for (const forbidden of ["posts", "tags", "archives", "search", "pagefind"]) {
    if (existsSync(join(staging, forbidden)))
      problems.push(`Forbidden leftover route or bundle exists: ${forbidden}/`);
  }

  const canonicalChecks: Array<{ file: string; expectedPath: string }> = [
    { file: "index.html", expectedPath: "/" },
    { file: "agents/index.html", expectedPath: "/agents/" },
    { file: "specs/index.html", expectedPath: "/specs/" },
    { file: "capabilities/index.html", expectedPath: "/capabilities/" },
    { file: "capabilities/1.0.0/index.html", expectedPath: "/capabilities/1.0.0/" },
    { file: "formats/1.0/index.html", expectedPath: "/formats/1.0/" },
    { file: "formats/1.1/index.html", expectedPath: "/formats/1.1/" },
    { file: "formats/1.2/index.html", expectedPath: "/formats/1.2/" },
    { file: "formats/1.3/index.html", expectedPath: "/formats/1.3/" },
    { file: "formats/1.4/index.html", expectedPath: "/formats/1.4/" },
    {
      file: "categories/randomized-and-probabilistic-algorithms/index.html",
      expectedPath: "/categories/randomized-and-probabilistic-algorithms/",
    },
    { file: "tasks/index.html", expectedPath: "/tasks/" },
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
  for (const task of snapshot.tasks) {
    canonicalChecks.push({
      file: `tasks/${task.id}/index.html`,
      expectedPath: `/tasks/${task.id}/`,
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
    snapshot: string;
    headerRuleCount: number;
    staticHeaderRuleCount: number;
    headerRuleLimit: number;
    usesWorker: boolean;
    editionRedirects: Record<string, string>;
    documentationLinks: FragmentLink[];
    hasRecommendation: boolean;
    comparisonRecordCount: number;
  };
  if (manifest.snapshot !== snapshot.snapshot)
    problems.push("Artifact manifest snapshot does not match the validated snapshot.");
  if (!manifest.usesWorker)
    problems.push("The Pages Worker is required for current comparisons and TOML routes.");
  const workerPath = join(staging, "_worker.js");
  const headers = existsSync(join(staging, "_headers"))
    ? readFileSync(join(staging, "_headers"), "utf8")
    : "";
  const worker = existsSync(workerPath) ? readFileSync(workerPath, "utf8") : "";
  if (existsSync(join(staging, "_redirects"))) {
    problems.push(
      "Unexpected _redirects file: one Worker owns TOML aliases, task and edition redirects and comparison routes.",
    );
  }
  for (const [alias, target] of Object.entries(manifest.editionRedirects)) {
    const file = target.endsWith("/") ? target + "index.html" : target;
    requireFile(staging, file.slice(1), problems);
    if (!worker.includes(`"${alias}":"${target}"`))
      problems.push(`Missing edition redirect from ${alias} to ${target}.`);
  }
  if (worker.includes("__COMPARE_CSS_HREF__"))
    problems.push("Worker stylesheet placeholder was not replaced during assembly.");
  if (headers.includes(".toml")) {
    problems.push("Competing static TOML header rules exist alongside the owning Worker.");
  }
  for (const catalog of snapshot.catalog) {
    if (!worker.includes(catalog.aliasPath))
      problems.push(`Worker lacks alias path ${catalog.aliasPath}.`);
    if (catalog.aliasTarget && !worker.includes(catalog.aliasTarget))
      problems.push(`Worker lacks alias target for ${catalog.id}.`);
    if (
      !catalog.aliasTarget &&
      !worker.includes("No current recommendation exists for this algorithm.")
    ) {
      problems.push("Worker lacks the missing-recommendation 404 response.");
    }
  }
  for (const release of snapshot.releases) {
    if (!worker.includes(release.tomlPath) || !worker.includes(release.fileName)) {
      problems.push(`Worker lacks pinned-file mapping for ${release.tomlPath}`);
    }
  }
  for (const [synonym, preferred] of Object.entries(snapshot.taskSynonyms)) {
    if (!worker.includes(`/tasks/${synonym}/`) || !worker.includes(`/tasks/${preferred}/`)) {
      problems.push(`Worker lacks task synonym redirect for ${synonym}.`);
    }
  }
  const expectedMethods = [
    ...new Set([
      ...snapshot.catalog.map((record) => record.id),
      ...snapshot.releases.map((release) => release.id),
    ]),
  ];
  if (manifest.comparisonRecordCount !== expectedMethods.length) {
    problems.push("Comparison record count does not match method count.");
  }
  for (const id of expectedMethods) {
    const recordText = requireFile(staging, `data/v1/compare/${id}.json`, problems);
    if (!recordText) continue;
    try {
      const record = JSON.parse(recordText) as {
        snapshot?: string;
        id?: string;
        column?: { id?: string };
      };
      if (record.snapshot !== snapshot.snapshot || record.id !== id || record.column?.id !== id) {
        problems.push(`Comparison record mismatch for ${id}.`);
      }
    } catch {
      problems.push(`Comparison record is not valid JSON for ${id}.`);
    }
  }
  for (const [fileName, key] of [
    ["catalog.json", "catalog"],
    ["relationships.json", "relationships"],
    ["tasks.json", "tasks"],
    ["taxonomy.json", "taxonomy"],
  ] as const) {
    const text = requireFile(staging, fileName, problems);
    if (!text) continue;
    try {
      const parsed = JSON.parse(text) as { schema?: string; snapshot?: string; items?: unknown[] };
      if (parsed.schema !== "1.0") problems.push(`${fileName} schema must be 1.0.`);
      if (parsed.snapshot !== snapshot.snapshot)
        problems.push(`${fileName} snapshot does not match the validated snapshot.`);
      if (!Array.isArray(parsed.items)) problems.push(`${fileName} items must be an array.`);
      void key;
    } catch {
      problems.push(`${fileName} is not valid JSON.`);
    }
  }
  try {
    const search = JSON.parse(
      requireFile(staging, "data/v1/search-index.json", problems) || "{}",
    ) as {
      snapshot?: string;
    };
    if (search.snapshot !== snapshot.snapshot) problems.push("Search index snapshot mismatch.");
    const apiCatalog = JSON.parse(
      requireFile(staging, "data/v1/catalog.json", problems) || "{}",
    ) as { snapshot?: string };
    if (apiCatalog.snapshot !== snapshot.snapshot) problems.push("Catalog API snapshot mismatch.");
    for (const edition of ["1.2", "1.3", "1.4"]) {
      const formatPage = requireFile(staging, `formats/${edition}/index.html`, problems);
      if (
        !formatPage.includes('id="capability-supports_deletion"') &&
        snapshot.taxonomy.capabilities.some((c) => c.key === "supports_deletion")
      ) {
        problems.push(`Format ${edition} reference lacks capability anchors.`);
      }
    }
    const format13Page = requireFile(staging, "formats/1.3/index.html", problems);
    if (
      !format13Page.includes('id="field-spec-independent-ai-review"') ||
      !format13Page.includes('id="field-spec-human-review"')
    ) {
      problems.push("Format 1.3 reference lacks validation date fields.");
    }
    const format14Page = requireFile(staging, "formats/1.4/index.html", problems);
    if (
      !format14Page.includes('id="field-randomness-result-correctness"') ||
      !format14Page.includes('id="field-randomness-error-configurability"')
    ) {
      problems.push("Format 1.4 reference lacks randomness profile fields.");
    }
  } catch {
    problems.push("Derived JSON snapshot checks failed.");
  }

  // Check links against rendered IDs, including cross-page download and format anchors.
  const pageIds = new Map<string, Set<string>>();
  const fragmentLinks = [...manifest.documentationLinks];
  // Check that generated relative artifact references resolve inside the staged output.
  for (const fileName of walk(staging).filter((path) => path.endsWith(".html"))) {
    const html = readFileSync(join(staging, fileName), "utf8");
    const pagePath = "/" + fileName.replace(/index\.html$/, "");
    const ids = new Set<string>();
    for (const [, id] of html.matchAll(/\sid="([^"]+)"/g)) {
      if (!id) continue;
      if (ids.has(id)) problems.push(`Duplicate id in ${fileName}: ${id}`);
      ids.add(id);
    }
    pageIds.set(pagePath, ids);
    for (const [, path, fragment] of html.matchAll(
      /\shref="(?:https:\/\/algspec\.org(?=\/))?(\/[^"#?]*)?(?:\?[^"#]*)?#([a-zA-Z0-9_.:-]+)"/g,
    )) {
      if (fragment) fragmentLinks.push({ source: fileName, target: path || pagePath, fragment });
    }
    const references = [...html.matchAll(/(?:href|src)="(\/[^"#?]*)(?:[?#][^"]*)?"/g)].map(
      (match) => match[1] ?? "",
    );
    for (const reference of new Set(references)) {
      if (reference.length === 0 || Object.hasOwn(manifest.editionRedirects, reference)) continue;
      const compareMatch = /^\/compare\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/.*\/$/.exec(reference);
      if (compareMatch) {
        const ids = reference
          .replace(/^\/compare\//, "")
          .replace(/\/$/, "")
          .split("/");
        if (
          ids.length >= 2 &&
          ids.length <= 4 &&
          new Set(ids).size === ids.length &&
          ids.every((id) =>
            [
              ...snapshot.catalog.map((record) => record.id),
              ...snapshot.releases.map((release) => release.id),
            ].includes(id),
          )
        ) {
          continue;
        }
      }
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

  problems.push(...fragmentProblems(fragmentLinks, pageIds, manifest.editionRedirects));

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
        snapshot: snapshot.snapshot,
        specsCommit: snapshot.specsCommit,
        websiteCommit: resolvedWebsiteCommit(websiteRoot),
        snapshotSchema: snapshot.schemaVersion,
        validatorVersion: snapshot.validatorVersion,
        capabilityRegistryVersion: snapshot.taxonomy.capabilitiesVersion,
        termsVersion: snapshot.taxonomy.termsVersion,
        toolchain: {
          node: process.version,
          packageManager: (() => {
            try {
              return (
                (
                  JSON.parse(readFileSync(join(websiteRoot, "package.json"), "utf8")) as {
                    packageManager?: string;
                  }
                ).packageManager ?? ""
              );
            } catch {
              return "";
            }
          })(),
          lockfileSha256: sha256(readFileSync(join(websiteRoot, "pnpm-lock.yaml"))),
        },
        headerRuleMode: existsSync(join(dist, "_worker.js")) ? "pages-worker" : "static-headers",
        files: summary.files,
        htmlPagesChecked: summary.htmlPagesChecked,
        artifactDigest: summary.artifactDigest,
        routeInventory: snapshot.releases
          .map((release) => release.releasePagePath)
          .concat(snapshot.catalog.map((record) => `/specs/${record.id}/`)),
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
