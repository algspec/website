// Resolves trusted protected branch heads for the production workflow and verifies dispatch ancestry and stale candidates.
// Not responsible for building, deploying, holding Cloudflare credentials or trusting a dispatch payload's revision.
// Called by .github/workflows/production.yml resolve and deploy jobs with a read-only GitHub token.
import { appendFileSync, readFileSync } from "node:fs";

const WEBSITE = "algspec/website";
const SPECS = "algspec/specs";
const mode = process.argv[2] ?? "resolve";
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error("GITHUB_TOKEN is required.");
  process.exit(2);
}

async function api(path) {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "algspec-production-resolver/1.0",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub API ${path} returned HTTP ${response.status}`);
  return response.json();
}

async function mainHead(repo) {
  const data = await api(`/repos/${repo}/commits/main`);
  const sha = data?.sha;
  if (typeof sha !== "string" || !/^[0-9a-f]{40}$/.test(sha))
    throw new Error(`Could not resolve ${repo} main head.`);
  return sha;
}

function output(values) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  for (const [key, value] of Object.entries(values))
    appendFileSync(file, `${key}=${String(value).replaceAll("\n", " ")}\n`);
}

function isSha(value) {
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value);
}

async function resolve() {
  const event = process.env.EVENT_NAME ?? "";
  const websiteHead = await mainHead(WEBSITE);
  const specsHead = await mainHead(SPECS);
  let websiteSha = websiteHead;
  let specsSha = specsHead;
  let force = String(process.env.INPUT_FORCE_REBUILD ?? "").toLowerCase() === "true";
  let source = event;

  if (event === "push") {
    const pushed = process.env.PUSH_SHA ?? "";
    if (!isSha(pushed)) throw new Error("Push event did not include a full commit ID.");
    if (pushed !== websiteHead)
      throw new Error(
        `Pushed website commit ${pushed} is not the protected main head ${websiteHead}.`,
      );
    websiteSha = pushed;
  } else if (event === "workflow_dispatch") {
    const override = process.env.INPUT_WEBSITE_SHA ?? "";
    if (override.length > 0) {
      if (!isSha(override))
        throw new Error("website_sha override must be a full 40-character commit ID.");
      websiteSha = override;
      source = "audited website_sha override";
      force = true;
    }
  } else if (event === "repository_dispatch") {
    const payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
    if (payload.client_payload?.repository !== SPECS)
      throw new Error("Dispatch payload repository is not algspec/specs.");
    const notified = payload.client_payload?.specs_sha;
    if (!isSha(notified))
      throw new Error("Dispatch payload did not contain a full specs commit ID.");
    const comparison = await api(`/repos/${SPECS}/compare/${notified}...${specsHead}`);
    if (!comparison || !["ahead", "identical"].includes(comparison.status)) {
      throw new Error(
        `Notified specs commit ${notified} is not in the protected specs main history.`,
      );
    }
    source = `repository_dispatch checked against ${specsHead}`;
  } else if (event !== "schedule") {
    throw new Error(`Unsupported production trigger: ${event}`);
  }

  let skip = false;
  if (!force) {
    let last = "";
    try {
      const variable = await api(`/repos/${WEBSITE}/actions/variables/LAST_DEPLOYED_PAIR`);
      last = variable?.value ?? "";
    } catch {
      // The job token may lack permission to read repository variables (403).
      // Treat the last deployed pair as unknown and rebuild rather than skip.
      console.log("::warning::LAST_DEPLOYED_PAIR unreadable; treating as unset and rebuilding.");
    }
    skip = last === `${websiteSha}:${specsSha}`;
  }
  output({
    website_sha: websiteSha,
    specs_sha: specsSha,
    website_head: websiteHead,
    specs_head: specsHead,
    skip: String(skip),
    force_rebuild: String(force),
    source,
  });
  console.log(
    `Resolved website=${websiteSha} specs=${specsSha} skip=${skip} force=${force} source=${source}`,
  );
  if (source === "audited website_sha override") {
    console.log(
      `::warning title=Audited website override::Building website commit ${websiteSha} against protected specs ${specsSha}.`,
    );
  }
}

async function checkHeads() {
  const expectedWebsite = process.env.EXPECTED_WEBSITE_SHA ?? "";
  const expectedSpecs = process.env.EXPECTED_SPECS_SHA ?? "";
  const websiteHead = await mainHead(WEBSITE);
  const specsHead = await mainHead(SPECS);
  const current = websiteHead === expectedWebsite && specsHead === expectedSpecs;
  output({ current: String(current), website_head: websiteHead, specs_head: specsHead });
  console.log(
    `Protected heads: website=${websiteHead} specs=${specsHead}; candidate current=${current}`,
  );
}

try {
  if (mode === "check-heads") await checkHeads();
  else await resolve();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
