// Exercise the production resolver as a scheduled run with offline GitHub responses.
// No credentials, real API calls or deployment steps are needed.
import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

const website = "a".repeat(40);
const specs = "b".repeat(40);
const base = "/repos/algspec/website";
const deployments = base + "/deployments?environment=production&per_page=1";
const statuses = base + "/deployments/12/statuses?per_page=1";
const run = base + "/actions/runs/34";
const artifacts = run + "/artifacts";
const record = { name: `deployment-record-${website}-${specs}`, expired: false };
const success = {
  state: "success",
  log_url: "https://github.com/algspec/website/actions/runs/34/job/56",
};
const production = {
  path: ".github/workflows/production.yml",
  head_branch: "main",
  conclusion: "success",
  status: "completed",
};

function reconcile(overrides: Record<string, unknown> = {}, force = false) {
  const responses = {
    [base + "/commits/main"]: { sha: website },
    "/repos/algspec/specs/commits/main": { sha: specs },
    [deployments]: [{ id: 12 }],
    [statuses]: [success],
    [run]: production,
    [artifacts]: { artifacts: [record] },
    ...overrides,
  };
  const code = `globalThis.fetch=async url=>{
 const data=JSON.parse(process.env.FIXTURES)[url.replace("https://api.github.com","")];
 return data ? Response.json(data) : new Response(null,{status:403});
 };
 await import("./scripts/production-resolve.mjs");`;
  return execFileSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
    env: {
      GITHUB_TOKEN: "fixture",
      EVENT_NAME: "schedule",
      INPUT_FORCE_REBUILD: String(force),
      FIXTURES: JSON.stringify(responses),
    },
  });
}
it("skips scheduled builds for the exact verified production pair", () => {
  expect(reconcile()).toContain("skip=true force=false source=schedule");
});
it.each([
  ["website changed", { [base + "/commits/main"]: { sha: "c".repeat(40) } }],
  ["specs changed", { "/repos/algspec/specs/commits/main": { sha: "d".repeat(40) } }],
  ["no deployment", { [deployments]: [] }],
  ["unreadable state", { [deployments]: null }],
  ["failed deployment", { [statuses]: [{ ...success, state: "failure" }, success] }],
  ["foreign workflow", { [run]: { ...production, path: ".github/workflows/ci.yml" } }],
  ["failed run", { [run]: { ...production, conclusion: "failure" } }],
  ["missing record", { [artifacts]: { artifacts: [] } }],
  ["expired record", { [artifacts]: { artifacts: [{ ...record, expired: true }] } }],
] as const)("rebuilds when %s", (_, overrides) => {
  expect(reconcile(overrides)).toContain("skip=false");
});
it("honors a forced rebuild", () => {
  expect(reconcile({}, true)).toContain("skip=false force=true");
});
