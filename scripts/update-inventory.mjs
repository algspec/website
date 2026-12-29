// Merges newly verified release identities from a deployment snapshot into the trusted published-byte inventory.
// Not responsible for deploying, approving the change or rewriting an existing release identity.
// Run by a maintainer against an approved deployment snapshot, then open a pull request on the protected website branch.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
const snapshotPath = option("--snapshot");
const inventoryPath = option("--inventory");
if (!snapshotPath || !inventoryPath || !existsSync(snapshotPath) || !existsSync(inventoryPath)) {
  console.error(
    "Usage: node scripts/update-inventory.mjs --snapshot <snapshot.json> --inventory <published-releases.json>",
  );
  process.exit(2);
}
const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));
const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"));
if (
  !inventory ||
  typeof inventory !== "object" ||
  typeof inventory.releases !== "object" ||
  inventory.releases === null
) {
  console.error("Trusted inventory must contain a releases object.");
  process.exit(2);
}
const existingKeys = new Set(Object.keys(inventory.releases));
let added = 0;
let unchanged = 0;
for (const release of snapshot.releases) {
  const key = `${release.id}@${release.version}`;
  const entry = {
    id: release.id,
    version: release.version,
    format: release.format,
    bytes: release.bytes,
    sha256: release.sha256,
    publicPath: release.tomlPath,
    sourcePath: release.sourcePath,
  };
  const previous = inventory.releases[key];
  if (previous) {
    for (const field of ["id", "version", "format", "bytes", "sha256", "publicPath"]) {
      if (String(previous[field]) !== String(entry[field])) {
        console.error(
          `Existing release ${key} has a different ${field}; refusing to rewrite trusted inventory.`,
        );
        process.exit(1);
      }
    }
    unchanged += 1;
    continue;
  }
  inventory.releases[key] = entry;
  existingKeys.add(key);
  added += 1;
}
const sortedReleases = Object.fromEntries(
  Object.entries(inventory.releases).sort(([left], [right]) => left.localeCompare(right, "en")),
);
const next = { schemaVersion: 1, releases: sortedReleases };
writeFileSync(inventoryPath, `${JSON.stringify(next, null, 2)}\n`);
console.log(
  `Inventory checked: ${unchanged} existing release(s) unchanged, ${added} new release(s) added.`,
);
console.log(
  "Review and merge the inventory change through the protected website branch before relying on it.",
);
