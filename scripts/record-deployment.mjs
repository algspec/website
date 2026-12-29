// Merges deployment candidate/result details into a durable deployment record outside the uploaded artifact.
// Not responsible for uploading to Cloudflare or making deployment decisions.
// Called by the production workflow around staging and production smoke tests.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const args = process.argv.slice(2);
function option(name, fallback = "") {
  const index = args.indexOf(name);
  return index >= 0 ? (args[index + 1] ?? fallback) : fallback;
}
const file = option("--file");
if (!file) {
  console.error("Usage: node scripts/record-deployment.mjs --file <path> --status <status>");
  process.exit(2);
}
let record = {};
if (existsSync(file)) {
  try {
    record = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    record = {};
  }
}
const now = new Date().toISOString();
const wranglerExcerpt =
  process.env.WRANGLER_LOG && existsSync(process.env.WRANGLER_LOG)
    ? readFileSync(process.env.WRANGLER_LOG, "utf8").slice(-1200)
    : (record.wranglerLogExcerpt ?? "");
const idMatch = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.exec(
  wranglerExcerpt,
);
record = {
  ...record,
  schemaVersion: 1,
  specsRepository: "algspec/specs",
  websiteRepository: "algspec/website",
  websiteSha: process.env.WEBSITE_SHA ?? record.websiteSha ?? "",
  specsSha: process.env.SPECS_SHA ?? record.specsSha ?? "",
  artifactDigest: process.env.ARTIFACT_DIGEST ?? record.artifactDigest ?? "",
  snapshotSchema: Number(process.env.SNAPSHOT_SCHEMA ?? record.snapshotSchema ?? 0),
  headerRuleMode: process.env.HEADER_RULE_MODE ?? record.headerRuleMode ?? "",
  status: option("--status", record.status ?? "unknown"),
  stagingUrl: process.env.STAGING_URL ?? record.stagingUrl ?? "",
  productionUrl: process.env.PRODUCTION_URL ?? record.productionUrl ?? "",
  pagesDeploymentId:
    process.env.PAGES_DEPLOYMENT_ID ?? record.pagesDeploymentId ?? (idMatch ? idMatch[0] : ""),
  smoke: process.env.SMOKE_RESULT
    ? {
        [process.env.SMOKE_RESULT.split(":")[0]]: process.env.SMOKE_RESULT.split(":")
          .slice(1)
          .join(":"),
      }
    : (record.smoke ?? {}),
  wranglerLogExcerpt: wranglerExcerpt,
  recordedAt: now,
};
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
console.log(`Deployment record updated: status=${record.status} at ${now}`);
