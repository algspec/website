// Copies validated downloads and generated artifacts into Astro staging with strict collision and digest checks.
// Not responsible for validation decisions, HTML rendering or deployment credentials.
// Called by scripts/build.ts before verify-build.ts promotes the output.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { Snapshot } from "../../src/lib/types.ts";

export interface AssembleResult {
  copiedGenerated: number;
  copiedReleases: number;
}

const EXCLUDED_PREFIXES = ["guides/", "needs/", "artifact-manifest.json"];

function ensureTarget(staging: string, relativePath: string): string {
  const target = resolve(staging, relativePath);
  const root = resolve(staging);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    throw new Error(`Artifact path escapes staging: ${relativePath}`);
  }
  if (existsSync(target)) throw new Error(`Artifact path collision in staging: ${relativePath}`);
  mkdirSync(dirname(target), { recursive: true });
  return target;
}

function listFiles(directory: string, base = directory): string[] {
  if (!existsSync(directory)) return [];
  const result: string[] = [];
  for (const entry of readdirSync(directory)) {
    const absolute = join(directory, entry);
    if (statSync(absolute).isDirectory()) result.push(...listFiles(absolute, base));
    else result.push(relative(base, absolute).replaceAll("\\", "/"));
  }
  return result.sort();
}

export function assembleOutput(input: {
  websiteRoot: string;
  specsDir: string;
  snapshot: Snapshot;
  staging: string;
  generated: string;
}): AssembleResult {
  const { specsDir, snapshot, staging, generated } = input;
  const generatedFiles = listFiles(generated).filter(
    (path) => !EXCLUDED_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix)),
  );
  let copiedGenerated = 0;
  const cssAssets = existsSync(join(staging, "_astro"))
    ? readdirSync(join(staging, "_astro"))
        .filter((name) => name.endsWith(".css"))
        .sort()
    : [];
  const cssHref = cssAssets.length > 0 ? `/_astro/${cssAssets[0]}` : "/_astro/site.css";
  for (const path of generatedFiles) {
    const target = ensureTarget(staging, path);
    if (path === "_worker.js") {
      const content = readFileSync(join(generated, path), "utf8").replaceAll(
        "__COMPARE_CSS_HREF__",
        cssHref,
      );
      writeFileSync(target, content);
    } else {
      copyFileSync(join(generated, path), target);
    }
    copiedGenerated += 1;
  }

  const specsRoot = resolve(specsDir);
  let copiedReleases = 0;
  for (const release of snapshot.releases) {
    const source = resolve(specsRoot, release.sourcePath);
    if (source !== specsRoot && !source.startsWith(`${specsRoot}${sep}`)) {
      throw new Error(`Release source escapes specs checkout: ${release.sourcePath}`);
    }
    if (!existsSync(source)) throw new Error(`Release source is missing: ${release.sourcePath}`);
    const bytes = readFileSync(source);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== release.sha256 || bytes.length !== release.bytes) {
      throw new Error(
        `Release source no longer matches the validated snapshot: ${release.sourcePath}`,
      );
    }
    const relativePath = release.tomlPath.replace(/^\/+/, "");
    const target = ensureTarget(staging, relativePath);
    copyFileSync(source, target);
    copiedReleases += 1;
  }
  return { copiedGenerated, copiedReleases };
}
