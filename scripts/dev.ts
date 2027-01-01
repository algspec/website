// Starts the prepared Astro development server and watches both source trees, keeping the last valid snapshot on invalid input.
// Not responsible for validation rules, production builds or deployment.
// Entry point for the pnpm dev command.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, watch, type FSWatcher } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tsxBinary = join(websiteRoot, "node_modules", ".bin", "tsx");
const astroBinary = join(websiteRoot, "node_modules", ".bin", "astro");
const configured = process.env.ALGSPEC_SPECS_DIR;
const specsDir = configured
  ? resolve(isAbsolute(configured) ? configured : join(websiteRoot, configured))
  : resolve(websiteRoot, "../specs");

function runPrepare(): number {
  const result = spawnSync(tsxBinary, [join(websiteRoot, "scripts", "prepare-specs.ts"), "--dev"], {
    cwd: websiteRoot,
    stdio: "inherit",
  });
  return result.status ?? 1;
}

if (runPrepare() !== 0) {
  console.error(
    "Initial spec preparation failed; fix the diagnostic above before starting the development server.",
  );
  process.exit(1);
}

// Astro 7 starts dev as a background process when standard input is not an interactive TTY.
// Keep this watcher process alive separately and stop the named dev server on exit.
const astro = spawn(astroBinary, ["dev", "--host", "127.0.0.1"], {
  cwd: websiteRoot,
  stdio: "inherit",
});
astro.on("error", (error) => console.error(`Could not start Astro dev: ${error.message}`));
let timer: NodeJS.Timeout | undefined;
let preparing = false;
let queued = false;

function prepareAfterChange(changed: string): void {
  if (preparing) {
    queued = true;
    return;
  }
  preparing = true;
  console.log(`Specs change detected (${changed}); validating and regenerating derived artifacts…`);
  const code = runPrepare();
  preparing = false;
  if (code === 0)
    console.log(
      "Specs snapshot updated. Pages that import it reload; a full refresh is also safe.",
    );
  else
    console.warn(
      "Specs validation failed. The previous valid snapshot remains visible with the stale-data warning.",
    );
  if (queued) {
    queued = false;
    prepareAfterChange("queued change");
  }
}

const watchers: FSWatcher[] = [];
const directories = [
  "entries",
  "catalog",
  "taxonomy",
  "formats",
  "capabilities",
  "guides",
  "needs",
  "templates",
].map((name) => join(specsDir, name));
for (const directory of directories) {
  if (!existsSync(directory)) continue;
  try {
    const watcher = watch(directory, { recursive: true }, (_event, filename) => {
      clearTimeout(timer);
      timer = setTimeout(() => prepareAfterChange(filename ? String(filename) : directory), 300);
    });
    watchers.push(watcher);
  } catch {
    const watcher = watch(directory, (_event, filename) => {
      clearTimeout(timer);
      timer = setTimeout(() => prepareAfterChange(filename ? String(filename) : directory), 300);
    });
    watchers.push(watcher);
  }
}
console.log(`Watching specs directories under ${specsDir}`);

function shutdown(): void {
  for (const watcher of watchers) watcher.close();
  spawnSync(astroBinary, ["dev", "stop"], { cwd: websiteRoot, stdio: "inherit" });
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
