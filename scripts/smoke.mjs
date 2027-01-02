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

  const agentsPage = await request("/agents/");
  record(agentsPage.response.status === 200, `/agents/ returned ${agentsPage.response.status}`);
  record(
    Buffer.from(agentsPage.bytes).toString("utf8").includes("AI Agent Integration"),
    "AI Agent Integration page content missing",
  );
  const llms = await request("/llms.txt");
  record(llms.response.status === 200, `/llms.txt returned ${llms.response.status}`);
  record(
    header(llms.response, "content-type").includes("text/plain"),
    `/llms.txt content-type is ${header(llms.response, "content-type")}`,
  );
  record(
    Buffer.from(llms.bytes).toString("utf8").includes("https://algspec.org/agents/"),
    "llms.txt lacks the AI Agent Integration link",
  );

  for (const alias of [
    "/formats/latest/",
    "/formats/latest/Algorithm-Specification.md",
    "/capabilities/latest/",
    "/capabilities/latest/AlgSpec-Capabilities.md",
    "/capabilities/latest/capabilities.json",
  ]) {
    const { response } = await request(alias);
    record(response.status === 302, `${alias} returned ${response.status}`);
    record(header(response, "cache-control").includes("no-store"), `${alias} is cacheable`);
    const target = header(response, "location");
    const path = target.startsWith(base + "/") ? target.slice(base.length) : target;
    const versioned = /^\/(formats\/\d+\.\d+|capabilities\/\d+\.\d+\.\d+)\//.test(path);
    record(versioned, `${alias} has unexpected destination ${target}`);
    if (versioned)
      record((await request(path)).response.status === 200, `${alias} target failed: ${path}`);
  }

  const formatPage = await request("/formats/1.4/");
  record(
    formatPage.response.status === 200,
    `/formats/1.4/ returned ${formatPage.response.status}`,
  );
  record(
    Buffer.from(formatPage.bytes).toString("utf8").includes("Algorithm Specification 1.4"),
    "Format 1.4 reference content missing",
  );
  const categoryPage = await request("/categories/randomized-and-probabilistic-algorithms/");
  record(
    categoryPage.response.status === 200,
    `/categories/randomized-and-probabilistic-algorithms/ returned ${categoryPage.response.status}`,
  );
  for (const path of [
    "/capabilities/",
    "/capabilities/1.0.0/",
    "/capabilities/1.0.0/AlgSpec-Capabilities-1.0.0.md",
    "/capabilities/1.0.0/capabilities.json",
  ]) {
    const result = await request(path);
    record(result.response.status === 200, `${path} returned ${result.response.status}`);
  }
  for (const edition of ["1.2", "1.3", "1.4"]) {
    for (const path of [
      `/formats/${edition}/standard.md`,
      `/formats/${edition}/capabilities.md`,
      `/formats/${edition}/capabilities.json`,
    ]) {
      const response = await request(path);
      record(response.response.status === 200, `${path} returned ${response.response.status}`);
    }
  }

  for (const fileName of ["catalog.json", "relationships.json", "tasks.json", "taxonomy.json"]) {
    const response = await request(`/${fileName}`);
    record(response.response.status === 200, `/${fileName} returned ${response.response.status}`);
    try {
      const parsed = JSON.parse(Buffer.from(response.bytes).toString("utf8"));
      record(parsed.schema === "1.0", `/${fileName} schema is ${parsed.schema}`);
      record(
        typeof snapshot.snapshot === "string" && parsed.snapshot === snapshot.snapshot,
        `/${fileName} snapshot mismatch`,
      );
      record(Array.isArray(parsed.items), `/${fileName} items is not an array`);
    } catch {
      record(false, `/${fileName} is not valid JSON`);
    }
  }

  const tasksPage = await request("/tasks/");
  record(tasksPage.response.status === 200, `/tasks/ returned ${tasksPage.response.status}`);
  const taskSample = snapshot.tasks?.[0]?.id ?? "approximate-membership";
  const taskPage = await request(`/tasks/${taskSample}/`);
  record(
    taskPage.response.status === 200,
    `/tasks/${taskSample}/ returned ${taskPage.response.status}`,
  );
  const synonym = Object.entries(snapshot.taskSynonyms ?? {})[0];
  if (synonym) {
    const response = await request(`/tasks/${synonym[0]}/`, { maxRedirects: 0 });
    record(
      response.response.status === 302,
      `task synonym ${synonym[0]} returned ${response.response.status}`,
    );
    record(
      header(response.response, "location") === `/tasks/${synonym[1]}/`,
      `task synonym ${synonym[0]} location mismatch`,
    );
    record(
      header(response.response, "cache-control") === "no-store",
      "task synonym lacks no-store",
    );
  }

  const comparisonIds = [
    ...new Set([
      ...(snapshot.catalog ?? []).map((record) => record.id),
      ...snapshot.releases.map((release) => release.id),
    ]),
  ]
    .sort()
    .slice(0, 2);
  if (comparisonIds.length === 2) {
    const canonical = `/compare/${comparisonIds.join("/")}/`;
    const current = await request(canonical);
    record(current.response.status === 200, `${canonical} returned ${current.response.status}`);
    record(
      header(current.response, "content-type").includes("text/html"),
      `${canonical} content-type is ${header(current.response, "content-type")}`,
    );
    record(
      Buffer.from(current.bytes).toString("utf8").includes(`https://algspec.org${canonical}`),
      `${canonical} canonical URL missing`,
    );
    const permutation = await request(`/compare/${comparisonIds[1]}/${comparisonIds[0]}/`, {
      maxRedirects: 0,
    });
    record(
      permutation.response.status === 302,
      `comparison permutation returned ${permutation.response.status}`,
    );
    record(
      header(permutation.response, "location") === canonical,
      `comparison permutation location mismatch: ${header(permutation.response, "location")}`,
    );
    record(
      header(permutation.response, "cache-control") === "no-store",
      "comparison permutation lacks no-store",
    );
  }
  const invalidComparison = await request("/compare/not-a-method/also-missing/");
  record(
    invalidComparison.response.status === 404,
    `Invalid comparison returned ${invalidComparison.response.status}`,
  );
  record(
    header(invalidComparison.response, "cache-control") === "no-store",
    "Invalid comparison lacks no-store",
  );

  const previousFormatPage = await request("/formats/1.0/");
  record(
    previousFormatPage.response.status === 200,
    `/formats/1.0/ returned ${previousFormatPage.response.status}`,
  );
  record(
    Buffer.from(previousFormatPage.bytes)
      .toString("utf8")
      .includes("Previous edition — superseded by 1.4"),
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
