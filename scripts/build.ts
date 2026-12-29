// Runs the complete local production pipeline: clean, validate, type-check, build staging, assemble, verify and promote.
// Not responsible for Cloudflare uploads, credentials or the separate trusted deployment job.
// Entry point for pnpm build.
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assembleOutput } from "./lib/assemble.ts";
import { promoteStaging, verifyBuild } from "./verify-build.ts";
import type { Snapshot } from "../src/lib/types.ts";

const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tsxBinary = join(websiteRoot, "node_modules", ".bin", "tsx");
const astroBinary = join(websiteRoot, "node_modules", ".bin", "astro");
const buildRoot = join(websiteRoot, "build");
const staging = join(buildRoot, "staging");
const dist = join(websiteRoot, "dist");
const generated = join(buildRoot, "generated");
const configured = process.env.ALGSPEC_SPECS_DIR;
const specsDir = configured
  ? resolve(isAbsolute(configured) ? configured : join(websiteRoot, configured))
  : resolve(websiteRoot, "../specs");

function run(label: string, command: string, args: string[]): void {
  console.log(`\n[build] ${label}`);
  const result = spawnSync(command, args, {
    cwd: websiteRoot,
    stdio: "inherit",
    env: { ...process.env },
  });
  if (result.status !== 0) {
    console.error(`[build] ${label} failed with exit code ${result.status ?? "unknown"}.`);
    process.exit(result.status ?? 1);
  }
}

for (const path of [staging, generated]) {
  rmSync(path, { recursive: true, force: true });
}
run("Validating specs and preparing derived artifacts", tsxBinary, [
  join(websiteRoot, "scripts", "prepare-specs.ts"),
]);
run("Type-checking Astro and TypeScript", astroBinary, ["check"]);
run("Building static HTML and assets into staging", astroBinary, ["build"]);

const snapshotPath = join(buildRoot, "snapshot", "snapshot.json");
const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8")) as Snapshot;
const assembled = assembleOutput({ websiteRoot, specsDir, snapshot, staging, generated });
console.log(
  `\n[build] Assembled ${assembled.copiedGenerated} generated artifacts and ${assembled.copiedReleases} original TOML downloads.`,
);

let verification;
try {
  verification = verifyBuild({ websiteRoot, snapshot, staging, generated });
} catch (error) {
  console.error(
    `\n[build] Verification failed; dist/ was not replaced.\n${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
promoteStaging(staging, dist, websiteRoot, snapshot, verification.summary);
console.log(
  `[build] Verified and promoted ${verification.summary.files} files to dist/. Artifact digest: ${verification.summary.artifactDigest}`,
);
