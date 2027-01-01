// Reads the stable edition links for the website build and maps them to public paths.
// Selection belongs to the specs checkout. Staging verification checks the deployed targets.
import { lstatSync, readlinkSync } from "node:fs";
import { join } from "node:path";

function readTarget(directory: string, alias: string, pattern: RegExp): string {
  const link = join(directory, "latest", alias);
  const target = readlinkSync(link);
  const version = pattern.exec(target)?.[1];
  if (
    !version ||
    !lstatSync(join(directory, version)).isDirectory() ||
    !lstatSync(join(directory, "latest", target)).isFile()
  ) {
    throw new Error(`Expected a direct versioned file for ${link}, got ${target}`);
  }
  return version;
}

// Fail the build on missing or inconsistent selections before generating any redirect.
export function readEditionRedirects(specsDir: string): Readonly<Record<string, string>> {
  const format = readTarget(
    join(specsDir, "formats"),
    "Algorithm-Specification.md",
    /^\.\.\/(\d+\.\d+)\/Algorithm-Specification-\1\.md$/,
  );
  const root = join(specsDir, "capabilities");
  const version = readTarget(
    root,
    "AlgSpec-Capabilities.md",
    /^\.\.\/(\d+\.\d+\.\d+)\/AlgSpec-Capabilities-\1\.md$/,
  );
  const registry = readTarget(
    root,
    "capabilities.json",
    /^\.\.\/(\d+\.\d+\.\d+)\/capabilities\.json$/,
  );
  if (version !== registry)
    throw new Error(`Capability editions disagree: ${version} and ${registry}`);

  return {
    "/formats/latest/": `/formats/${format}/`,
    "/formats/latest/Algorithm-Specification.md": `/formats/${format}/standard.md`,
    "/capabilities/latest/": `/capabilities/${version}/`,
    "/capabilities/latest/AlgSpec-Capabilities.md": `/capabilities/${version}/AlgSpec-Capabilities-${version}.md`,
    "/capabilities/latest/capabilities.json": `/capabilities/${registry}/capabilities.json`,
  };
}
