// Resolves the specs checkout, runs the authoritative Node.js validator and regenerates all derived website artifacts.
// Not responsible for building HTML, copying validated downloads or promoting a deployment.
// Invoked by scripts/dev.ts, scripts/build.ts and the package prepare:specs command.
import { latestDocumentationLinks } from "./lib/fragment-links.ts";
import { readEditionRedirects } from "./lib/edition-redirects.ts";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DevStatus, Snapshot } from "../src/lib/types.ts";
import {
  buildCatalogApi,
  buildCatalogChangeReport,
  buildCasesJsonl,
  buildDiscoveryIndexes,
  buildHeaders,
  buildReleaseApi,
  buildSearchIndex,
  buildSpecMarkdown,
  buildWorkerScript,
  curatedComparisons,
  headerRuleCount,
  HEADER_RULE_LIMIT,
  requiresWorker,
} from "../src/lib/derive.ts";
import {
  buildComparisonManifest,
  buildComparisonRecord,
  comparisonMethodIds,
} from "../src/lib/compare-data.ts";
import { HOME_EXAMPLES } from "../src/lib/home-examples.ts";
import { emptyFilters, searchRecords } from "../src/lib/search.ts";
import { validateHomeDemo } from "../src/lib/home-demo.ts";

const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildRoot = join(websiteRoot, "build");
const snapshotDir = join(buildRoot, "snapshot");
const snapshotPath = join(snapshotDir, "snapshot.json");
const statusPath = join(snapshotDir, "dev-status.json");
const generatedRoot = join(buildRoot, "generated");
const devMode = process.argv.includes("--dev");

function resolveSpecsDir(): string {
  const configured = process.env.ALGSPEC_SPECS_DIR;
  const resolved = configured
    ? resolve(isAbsolute(configured) ? configured : join(websiteRoot, configured))
    : resolve(websiteRoot, "../specs");
  return resolved;
}

function gitRevision(directory: string, fallbackEnvironmentName: string): string {
  const result = spawnSync("git", ["-C", directory, "rev-parse", "HEAD"], { encoding: "utf8" });
  if (result.status === 0) {
    const value = result.stdout.trim();
    if (/^[0-9a-f]{40}$/.test(value)) return value;
  }
  const fallback = process.env[fallbackEnvironmentName] ?? "";
  return /^[0-9a-f]{40}$/.test(fallback) ? fallback : "unknown";
}

function writeStatus(status: DevStatus): void {
  mkdirSync(snapshotDir, { recursive: true });
  writeFileSync(statusPath, `${JSON.stringify(status, null, 2)}\n`);
}

function writeArtifact(
  path: string,
  content: string | Uint8Array,
  manifest: Array<{ path: string; sha256: string; bytes: number }>,
): void {
  const absolute = join(generatedRoot, path);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, content);
  const bytes = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
  manifest.push({
    path: path.replaceAll("\\", "/"),
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
  });
}

function copyArtifact(
  source: string,
  target: string,
  manifest: Array<{ path: string; sha256: string; bytes: number }>,
): void {
  if (!existsSync(source)) return;
  writeArtifact(target, readFileSync(source), manifest);
}

function fail(message: string, diagnostics: string[]): never {
  writeStatus({ ok: false, updatedAt: new Date().toISOString(), diagnostics });
  if (!devMode) {
    for (const line of diagnostics) console.error(line);
    console.error(message);
  }
  process.exit(1);
}

if (!existsSync(snapshotDir)) mkdirSync(snapshotDir, { recursive: true });

const specsDir = resolveSpecsDir();
console.log(`Specs directory: ${specsDir}`);
if (!existsSync(join(specsDir, "entries")) || !existsSync(join(specsDir, "catalog"))) {
  const message = [
    `Required specs inputs are absent at ${specsDir}.`,
    "Clone the collection beside this repository or set ALGSPEC_SPECS_DIR:",
    "  git clone https://github.com/algspec/specs.git ../specs",
    "  ALGSPEC_SPECS_DIR=/absolute/path/to/specs pnpm dev",
  ].join("\n");
  writeStatus({ ok: false, updatedAt: new Date().toISOString(), diagnostics: message.split("\n") });
  if (!devMode) console.error(message);
  process.exit(1);
}

let editionRedirects: Readonly<Record<string, string>>;
try {
  editionRedirects = readEditionRedirects(specsDir);
} catch (error) {
  fail("Could not resolve the latest edition links.", [
    error instanceof Error ? error.message : String(error),
  ]);
}
const documentationLinks = [
  ...["README.md", "CONTRIBUTING.md", "templates/README.md"].flatMap((path) =>
    latestDocumentationLinks(`specs/${path}`, readFileSync(join(specsDir, path), "utf8")),
  ),
  ...["README.md", "public/llms.txt"].flatMap((path) =>
    latestDocumentationLinks(`website/${path}`, readFileSync(join(websiteRoot, path), "utf8")),
  ),
];
const specsSha = gitRevision(specsDir, "ALGSPEC_SPECS_SHA");
const websiteSha = gitRevision(websiteRoot, "ALGSPEC_WEBSITE_SHA");
const validatorEntry = join(specsDir, "validator", "cli.js");
const inventoryPath = join(websiteRoot, "inventory", "published-releases.json");
let previousSnapshot: Snapshot | null = null;
if (existsSync(snapshotPath)) {
  try {
    const candidate = JSON.parse(readFileSync(snapshotPath, "utf8")) as Snapshot;
    if (candidate?.schemaVersion === 2) previousSnapshot = candidate;
  } catch {
    previousSnapshot = null;
  }
}
if (!existsSync(inventoryPath)) {
  fail("The trusted published inventory is missing; publication is halted.", [
    `Missing inventory: ${inventoryPath}`,
    "The trusted inventory lives in the protected website repository, outside the specs change set.",
    "An editor must establish the first baseline with:",
    `  node ${validatorEntry} validate ${specsDir} --bootstrap-inventory ${inventoryPath}`,
  ]);
}

const validator = spawnSync(
  process.execPath,
  [
    validatorEntry,
    "validate",
    specsDir,
    "--snapshot",
    snapshotDir,
    "--inventory",
    inventoryPath,
    "--specs-sha",
    specsSha,
    "--website-sha",
    websiteSha,
  ],
  {
    cwd: specsDir,
    encoding: "utf8",
    timeout: 180_000,
  },
);
if (validator.status !== 0) {
  const diagnostics = `${validator.stdout ?? ""}\n${validator.stderr ?? ""}`
    .split("\n")
    .map((line) => line.trimEnd())
    .filter(
      (line) =>
        line.length > 0 && !line.startsWith("Wrote snapshot") && !line.startsWith("Validated "),
    );
  fail(
    "Validation failed. The previous valid snapshot was left in place for local preview.",
    diagnostics,
  );
}

let snapshot: Snapshot;
try {
  snapshot = JSON.parse(readFileSync(snapshotPath, "utf8")) as Snapshot;
} catch (error) {
  fail("The validator did not produce a readable snapshot.", [
    error instanceof Error ? error.message : String(error),
  ]);
}

if (snapshot.schemaVersion !== 2) {
  fail(`Unsupported snapshot schema version: ${String(snapshot.schemaVersion)}`, [
    `Expected snapshot schema version 2, received ${String(snapshot.schemaVersion)}.`,
  ]);
}

rmSync(generatedRoot, { recursive: true, force: true });
mkdirSync(generatedRoot, { recursive: true });
const manifest: Array<{ path: string; sha256: string; bytes: number }> = [];

const searchIndex = buildSearchIndex(snapshot);
for (const example of HOME_EXAMPLES) {
  const outcome = searchRecords(searchIndex.records, example.query, emptyFilters());
  const found = outcome.results.some((match) => match.record.id === example.expectId);
  if (!found) {
    fail("A homepage search suggestion does not resolve to its expected entry.", [
      `Suggestion: "${example.query}" expected ${example.expectId}.`,
      `Returned: ${outcome.results.map((match) => match.record.id).join(", ") || "no results"}.`,
    ]);
  }
}

const demo = validateHomeDemo(snapshot);
if (!demo.valid) console.warn(`Homepage demonstration needs editorial review: ${demo.message}`);

writeArtifact("data/v1/search-index.json", JSON.stringify(searchIndex), manifest);
writeArtifact(
  "data/v1/catalog.json",
  `${JSON.stringify(buildCatalogApi(snapshot, websiteSha), null, 2)}\n`,
  manifest,
);
for (const release of snapshot.releases) {
  const api = buildReleaseApi(snapshot, release, websiteSha);
  writeArtifact(
    `data/v1/${release.id}/${release.version}.json`,
    `${JSON.stringify(api, null, 2)}\n`,
    manifest,
  );
  writeArtifact(
    `specs/${release.id}/${release.version}/spec.md`,
    buildSpecMarkdown(snapshot, release),
    manifest,
  );
  const cases = buildCasesJsonl(release);
  if (cases !== null)
    writeArtifact(`specs/${release.id}/${release.version}/cases.jsonl`, cases, manifest);
}

const indexes = buildDiscoveryIndexes(snapshot);
writeArtifact("catalog.json", `${JSON.stringify(indexes.catalog, null, 2)}\n`, manifest);
writeArtifact(
  "relationships.json",
  `${JSON.stringify(indexes.relationships, null, 2)}\n`,
  manifest,
);
writeArtifact("tasks.json", `${JSON.stringify(indexes.tasks, null, 2)}\n`, manifest);
writeArtifact("taxonomy.json", `${JSON.stringify(indexes.taxonomy, null, 2)}\n`, manifest);

const compareManifest = buildComparisonManifest(snapshot);
writeArtifact(
  "data/v1/compare-manifest.json",
  `${JSON.stringify(compareManifest, null, 2)}\n`,
  manifest,
);
for (const id of comparisonMethodIds(snapshot)) {
  writeArtifact(
    `data/v1/compare/${id}.json`,
    `${JSON.stringify(buildComparisonRecord(snapshot, id), null, 2)}\n`,
    manifest,
  );
}
const curated = curatedComparisons(snapshot).filter((item) => !item.hasDrafts);
writeArtifact(
  "data/v1/curated-comparisons.json",
  `${JSON.stringify({ snapshot: snapshot.snapshot, comparisons: curated }, null, 2)}\n`,
  manifest,
);

for (const template of ["starter.toml", "example.toml", "README.md"]) {
  copyArtifact(join(specsDir, "templates", template), `templates/${template}`, manifest);
}
for (const edition of ["1.0", "1.1", "1.2", "1.3", "1.4"]) {
  copyArtifact(
    join(specsDir, "formats", edition, `Algorithm-Specification-${edition}.md`),
    `formats/${edition}/standard.md`,
    manifest,
  );
}

const capabilityRoot = join(specsDir, "capabilities");
const editions = readdirSync(capabilityRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^\d+\.\d+\.\d+$/.test(entry.name))
  .map((entry) => entry.name)
  .sort();
for (const version of editions) {
  const source = join(capabilityRoot, version);
  const name = `AlgSpec-Capabilities-${version}.md`;
  const registry = readFileSync(join(source, "capabilities.json"));
  const document = readFileSync(join(source, name), "utf8");
  if (JSON.parse(registry.toString()).version !== version) {
    throw new Error(`Registry version does not match capabilities/${version}`);
  }
  if (
    version === snapshot.taxonomy.capabilitiesVersion &&
    !registry.equals(readFileSync(join(specsDir, "taxonomy/capabilities.json")))
  ) {
    throw new Error(`Working registry differs from capability edition ${version}`);
  }
  writeArtifact(`capabilities/${version}/${name}`, document, manifest);
  writeArtifact(`capabilities/${version}/capabilities.json`, registry, manifest);

  // The format baselines stay pinned when the working taxonomy advances.
  if (version !== "1.0.0") continue;
  for (const format of ["1.2", "1.3", "1.4"]) {
    writeArtifact(`formats/${format}/capabilities.md`, document, manifest);
    writeArtifact(`formats/${format}/${name}`, document, manifest);
    writeArtifact(`formats/${format}/capabilities.json`, registry, manifest);
  }
}
for (const guide of readdirSync(join(specsDir, "guides")).filter((name) =>
  name.endsWith(".json"),
)) {
  copyArtifact(join(specsDir, "guides", guide), `guides/${guide}`, manifest);
}
copyArtifact(join(specsDir, "needs", "open-tasks.json"), "needs/open-tasks.json", manifest);

const useWorker = requiresWorker(snapshot);
const headers = buildHeaders(snapshot, useWorker);
writeArtifact("_headers", headers.content, manifest);
if (useWorker) {
  const workerScript = buildWorkerScript(snapshot, editionRedirects);
  writeArtifact("_worker.js", workerScript, manifest);
}
writeFileSync(
  join(buildRoot, "generated", "artifact-manifest.json"),
  `${JSON.stringify(
    {
      snapshot: snapshot.snapshot,
      editionRedirects,
      documentationLinks,
      artifacts: manifest.sort((a, b) => a.path.localeCompare(b.path)),
      headerRuleCount: headers.ruleCount,
      staticHeaderRuleCount: headerRuleCount(snapshot),
      headerRuleLimit: HEADER_RULE_LIMIT,
      usesWorker: useWorker,
      hasRecommendation: snapshot.catalog.some((record) => record.aliasTarget !== null),
      comparisonRecordCount: compareManifest.methods.length,
      discoveryIndexes: ["catalog.json", "relationships.json", "tasks.json", "taxonomy.json"],
    },
    null,
    2,
  )}\n`,
);

const reportsDir = join(buildRoot, "reports");
mkdirSync(reportsDir, { recursive: true });
writeFileSync(
  join(reportsDir, "discovery-report.json"),
  `${JSON.stringify({ snapshot: snapshot.snapshot, reports: snapshot.reports }, null, 2)}\n`,
);
writeFileSync(
  join(reportsDir, "catalog-change-report.json"),
  `${JSON.stringify(buildCatalogChangeReport(previousSnapshot, snapshot), null, 2)}\n`,
);

writeStatus({ ok: true, updatedAt: new Date().toISOString(), diagnostics: [] });
console.log(
  `Prepared snapshot (${snapshot.releases.length} releases), search index (${searchIndex.records.length} records), ${compareManifest.methods.length} comparison records and ${manifest.length} derived artifacts.`,
);
console.log(
  `Pages Worker: ${useWorker ? "enabled for edition redirects, current comparisons, task synonyms and exact TOML routes" : "disabled"}; header rules ${headers.ruleCount}/${HEADER_RULE_LIMIT}.`,
);
