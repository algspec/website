// Runs the Playwright CLI inside the digest-pinned Playwright container shared by CI and local visual updates.
// Not responsible for building dist, installing dependencies or deployment; callers pass Playwright CLI arguments.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const IMAGE =
  "mcr.microsoft.com/playwright@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const playwrightArgs = process.argv.slice(2);
if (playwrightArgs.length === 0) {
  console.error("Usage: pnpm test:e2e [playwright test arguments...]");
  process.exit(1);
}
if (!existsSync(resolve(root, "node_modules/@playwright/test/cli.js"))) {
  console.error("Missing dependencies. Run pnpm install --frozen-lockfile first.");
  process.exit(1);
}

const runtime = ["docker", "podman"].find(
  (command) => spawnSync(command, ["--version"], { stdio: "ignore" }).status === 0,
);
if (!runtime) {
  console.error("Docker or Podman is required to run Playwright in the pinned container.");
  process.exit(1);
}

const args = ["run", "--rm", "--init", "--ipc=host"];
const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
const gid = typeof process.getgid === "function" ? process.getgid() : undefined;
if (uid !== undefined && gid !== undefined) args.push("--user", `${uid}:${gid}`);
args.push(
  "-e",
  "HOME=/tmp",
  "-e",
  "XDG_CACHE_HOME=/tmp/.cache",
  "-v",
  `${root}:/work`,
  "-w",
  "/work",
);
if (process.env.CI) args.push("-e", "CI=true");
args.push(IMAGE, "node", "node_modules/@playwright/test/cli.js", ...playwrightArgs);

const result = spawnSync(runtime, args, { stdio: "inherit" });
process.exit(result.status ?? 1);
