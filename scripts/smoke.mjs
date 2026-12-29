// Runs post-deploy HTTP smoke tests against a staging or production origin using the validated snapshot manifest.
// Not responsible for deploying, uploading artifacts or holding credentials.
// Invoked by the production workflow after Wrangler staging and production uploads.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
const base = (option("--base") ?? "").replace(/\/+$/, "");
const snapshotPath = option("--snapshot");
const dist = option("--dist");
const expectedDigest = option("--expected-digest");
const verifyOnly = args.includes("--verify-only");
const failures = [];
let checks = 0;

function record(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}

function walk(directory, baseDirectory = directory) {
  const result = [];
  for (const entry of readdirSync(directory).sort()) {
    const absolute = join(directory, entry);
    if (statSync(absolute).isDirectory()) result.push(...walk(absolute, baseDirectory));
    else result.push(relative(baseDirectory, absolute).replaceAll("\\", "/"));
  }
  return result.sort();
}

function directoryDigest(root) {
  const hash = createHash("sha256");
  for (const path of walk(root)) {
    hash.update(path);
    hash.update("\0");
    hash.update(readFileSync(join(root, path)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

if (dist || expectedDigest) {
  if (!dist || !expectedDigest) {
    console.error("Both --dist and --expected-digest are required together.");
    process.exit(2);
  }
  const actual = directoryDigest(resolve(dist));
  record(
    actual === expectedDigest,
    `Artifact digest mismatch for ${dist}: expected ${expectedDigest}, found ${actual}`,
  );
  console.log(`Artifact digest verified: ${actual}`);
  if (failures.length > 0) {
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }
  if (verifyOnly) process.exit(0);
}
if (verifyOnly) process.exit(0);
if (!base.startsWith("https://") && !base.startsWith("http://")) {
  console.error(
    "Usage: node scripts/smoke.mjs --base <url> --snapshot <snapshot.json> [--dist <dir> --expected-digest <sha256>]",
  );
  process.exit(2);
}
if (!snapshotPath || !existsSync(snapshotPath)) {
  console.error(`Snapshot not found: ${snapshotPath ?? "(missing)"}`);
  process.exit(2);
}
const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));

async function request(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    redirect: "manual",
    headers: { "User-Agent": "algspec-smoke/1.0", Accept: "*/*" },
    signal: AbortSignal.timeout(15_000),
    ...init,
  });
  const bytes =
    init.method === "HEAD" ? new Uint8Array() : new Uint8Array(await response.arrayBuffer());
  return { response, bytes };
}

function header(response, name) {
  return response.headers.get(name) ?? "";
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function main() {
  const home = await request("/");
  record(home.response.status === 200, `/ returned ${home.response.status}`);
  record(
    header(home.response, "content-type").includes("text/html"),
    `/ content-type is ${header(home.response, "content-type")}`,
  );
  record(
    Buffer.from(home.bytes).toString("utf8").includes("Find an algorithm"),
    "Homepage content missing",
  );

  const formatPage = await request("/formats/1.1/");
  record(
    formatPage.response.status === 200,
    `/formats/1.1/ returned ${formatPage.response.status}`,
  );
  record(
    Buffer.from(formatPage.bytes).toString("utf8").includes("https://algspec.org/formats/1.1/"),
    "Format reference content missing",
  );

  const previousFormatPage = await request("/formats/1.0/");
  record(
    previousFormatPage.response.status === 200,
    `/formats/1.0/ returned ${previousFormatPage.response.status}`,
  );
  record(
    Buffer.from(previousFormatPage.bytes)
      .toString("utf8")
      .includes("Previous edition — superseded by 1.1"),
    "Format 1.0 previous-edition label missing",
  );
  const previousStandard = await request("/formats/1.0/standard.md");
  record(
    previousStandard.response.status === 200,
    `/formats/1.0/standard.md returned ${previousStandard.response.status}`,
  );

  let headChecked = false;
  for (const release of snapshot.releases) {
    const pinned = await request(release.tomlPath);
    record(
      pinned.response.status === 200,
      `${release.tomlPath} returned ${pinned.response.status}`,
    );
    record(
      header(pinned.response, "content-type").startsWith("application/toml"),
      `${release.tomlPath} content-type is ${header(pinned.response, "content-type")}`,
    );
    record(
      header(pinned.response, "content-disposition") ===
        `attachment; filename="${release.fileName}"`,
      `${release.tomlPath} content-disposition is ${header(pinned.response, "content-disposition")}`,
    );
    record(
      header(pinned.response, "cache-control") === "public, max-age=31536000, immutable",
      `${release.tomlPath} cache-control is ${header(pinned.response, "cache-control")}`,
    );
    record(sha256(pinned.bytes) === release.sha256, `${release.tomlPath} body digest mismatch`);
    record(pinned.bytes.length === release.bytes, `${release.tomlPath} body length mismatch`);

    if (!headChecked) {
      headChecked = true;
      const head = await request(release.tomlPath, { method: "HEAD" });
      record(
        head.response.status === 200,
        `HEAD ${release.tomlPath} returned ${head.response.status}`,
      );
      record(head.bytes.length === 0, `HEAD ${release.tomlPath} returned a body`);
      record(
        header(head.response, "content-disposition") ===
          `attachment; filename="${release.fileName}"`,
        `HEAD ${release.tomlPath} lost attachment filename`,
      );
      record(
        header(head.response, "cache-control") === "public, max-age=31536000, immutable",
        `HEAD ${release.tomlPath} lost immutable caching`,
      );
    }

    const releasePage = await request(release.releasePagePath);
    const releaseHtml = Buffer.from(releasePage.bytes).toString("utf8");
    record(
      releasePage.response.status === 200,
      `${release.releasePagePath} returned ${releasePage.response.status}`,
    );
    record(
      releaseHtml.includes(`rel="canonical" href="https://algspec.org${release.releasePagePath}"`),
      `${release.releasePagePath} canonical URL mismatch`,
    );
    record(
      releaseHtml.includes(release.sha256),
      `${release.releasePagePath} does not show the original TOML digest`,
    );
    record(
      releaseHtml.includes(`rel="alternate" type="application/toml"`),
      `${release.releasePagePath} lacks the TOML alternate link`,
    );
    for (const notice of release.notices) {
      record(
        releaseHtml.includes(notice.reason),
        `${release.releasePagePath} does not display notice dated ${notice.date}`,
      );
    }

    const currentPage = await request(`/specs/${release.id}/`);
    record(
      currentPage.response.status === 200,
      `/specs/${release.id}/ returned ${currentPage.response.status}`,
    );
  }

  for (const catalog of snapshot.catalog) {
    const alias = await request(catalog.aliasPath);
    if (catalog.aliasTarget) {
      record(
        alias.response.status === 302,
        `${catalog.aliasPath} returned ${alias.response.status} instead of 302`,
      );
      record(
        header(alias.response, "cache-control") === "no-store",
        `${catalog.aliasPath} redirect lacks no-store`,
      );
      const target = new URL(header(alias.response, "location"), base).pathname;
      record(
        target === catalog.aliasTarget,
        `${catalog.aliasPath} redirected to ${target} instead of ${catalog.aliasTarget}`,
      );
      const followed = await request(header(alias.response, "location") || catalog.aliasTarget);
      const release = snapshot.releases.find(
        (item) => item.id === catalog.id && item.version === catalog.recommendedVersion,
      );
      record(
        followed.response.status === 200,
        `Followed alias ${catalog.aliasPath} returned ${followed.response.status}`,
      );
      record(
        header(followed.response, "content-disposition") ===
          `attachment; filename="${release?.fileName}"`,
        `Followed alias ${catalog.aliasPath} filename mismatch`,
      );
      record(
        sha256(followed.bytes) === release?.sha256,
        `Followed alias ${catalog.aliasPath} digest mismatch`,
      );
      record(
        header(followed.response, "cache-control") === "public, max-age=31536000, immutable",
        `Followed alias ${catalog.aliasPath} lacks immutable caching`,
      );
    } else {
      record(
        alias.response.status === 404,
        `${catalog.aliasPath} returned ${alias.response.status} instead of 404 for no recommendation`,
      );
      record(
        header(alias.response, "cache-control") === "no-store",
        `${catalog.aliasPath} missing-recommendation response lacks no-store`,
      );
    }
  }

  const missingToml = await request("/specs/does-not-exist-9.9.9.toml");
  record(
    missingToml.response.status === 404,
    `Missing versioned TOML returned ${missingToml.response.status}`,
  );

  const notFound = await request("/smoke-test-path-that-does-not-exist");
  record(notFound.response.status === 404, `Unknown path returned ${notFound.response.status}`);
  record(
    header(notFound.response, "content-type").includes("text/html"),
    `Unknown path content-type is ${header(notFound.response, "content-type")}`,
  );

  if (failures.length > 0) {
    console.error(`Smoke tests failed at ${base}: ${failures.length} of ${checks} checks failed.`);
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }
  console.log(`Smoke tests passed at ${base}: ${checks} checks.`);
}

main().catch((error) => {
  console.error(
    `Smoke test error at ${base}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
