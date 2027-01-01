// Configures the static Astro build for algspec.org and its AstroPaper-derived shell.
// Not responsible for validating specs, copying downloads or promoting a deployment.
// Loaded by Astro CLI for dev, check, build and preview.
import { defineConfig } from "astro/config";
import type { AstroIntegration } from "astro";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";

import type { Snapshot } from "./src/lib/types.ts";
import { selectedTaskCandidates } from "./src/lib/derive.ts";

const excludedPaths = new Set<string>(["/formats/", "/compare/"]);
const snapshotPath = resolve(process.cwd(), "build", "snapshot", "snapshot.json");
let snapshot: Snapshot | null = null;
if (existsSync(snapshotPath)) {
  snapshot = JSON.parse(readFileSync(snapshotPath, "utf8")) as Snapshot;
  for (const release of snapshot.releases) {
    if (release.effectiveStatus === "draft") excludedPaths.add(release.releasePagePath);
  }
  for (const task of snapshot.tasks) {
    if (!selectedTaskCandidates(snapshot, task.id).length) excludedPaths.add(`/tasks/${task.id}/`);
  }
  for (const synonym of Object.keys(snapshot.taskSynonyms ?? {})) {
    excludedPaths.add(`/tasks/${synonym}/`);
  }
}
const curatedPath = resolve(
  process.cwd(),
  "build",
  "generated",
  "data",
  "v1",
  "curated-comparisons.json",
);
let customPages: string[] = [];
if (existsSync(curatedPath)) {
  try {
    const curated = JSON.parse(readFileSync(curatedPath, "utf8")) as {
      comparisons?: Array<{ path: string }>;
    };
    customPages = (curated.comparisons ?? []).map((item) => `https://algspec.org${item.path}`);
  } catch {
    customPages = [];
  }
}

// Dev-only: generated artifacts (e.g. /data/v1/search-index.json) exist only under
// build/generated until the build assembler copies them into staging, so the dev
// server would 404 them and browser search would fall back to the static index.
const generatedRoot = resolve(process.cwd(), "build", "generated");
const devGeneratedPrefixes = ["data/", "specs/", "templates/", "formats/", "capabilities/"];
const devGeneratedTypes: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".jsonl": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".toml": "application/toml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};
const generatedArtifactsDev: AstroIntegration = {
  name: "algspec-generated-artifacts-dev",
  hooks: {
    "astro:server:setup": ({ server }) => {
      server.middlewares.use((req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        let pathname: string;
        try {
          pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
        } catch {
          return next();
        }
        const relative = pathname.replace(/^\/+/, "");
        if (!devGeneratedPrefixes.some((prefix) => relative.startsWith(prefix))) return next();
        if (relative.startsWith("formats/latest/") || relative.startsWith("capabilities/latest/")) {
          const path = resolve(generatedRoot, "artifact-manifest.json");
          if (!existsSync(path)) return next();
          const manifest: { editionRedirects: Record<string, string> } = JSON.parse(
            readFileSync(path, "utf8"),
          );
          const target = manifest.editionRedirects[pathname];
          if (target) {
            res.writeHead(302, { Location: target, "Cache-Control": "no-store" });
            res.end();
            return;
          }
        }
        const file = resolve(generatedRoot, relative);
        if (file !== generatedRoot && !file.startsWith(generatedRoot + sep)) return next();
        if (!existsSync(file) || !statSync(file).isFile()) return next();
        res.writeHead(200, {
          "Content-Type": devGeneratedTypes[extname(file)] ?? "application/octet-stream",
          "Cache-Control": "no-cache",
        });
        res.end(req.method === "HEAD" ? undefined : readFileSync(file));
      });
    },
  },
};

export default defineConfig({
  site: "https://algspec.org",
  output: "static",
  outDir: "./build/staging",
  publicDir: "./public",
  build: {
    format: "directory",
  },
  trailingSlash: "always",
  integrations: [
    generatedArtifactsDev,
    sitemap({
      customPages,
      filter: (page) => {
        const path = new URL(page).pathname;
        return !excludedPaths.has(path);
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
  markdown: {
    shikiConfig: {
      themes: { light: "min-light", dark: "night-owl" },
      defaultColor: false,
      wrap: true,
    },
  },
  devToolbar: {
    enabled: false,
  },
});
