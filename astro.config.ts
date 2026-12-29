// Configures the static Astro build for algspec.org and its AstroPaper-derived shell.
// Not responsible for validating specs, copying downloads or promoting a deployment.
// Loaded by Astro CLI for dev, check, build and preview.
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

interface ConfigRelease {
  effectiveStatus: string;
  releasePagePath: string;
}
interface ConfigSnapshot {
  releases: ConfigRelease[];
}
const draftPreviewPaths = new Set<string>(["/formats/"]);
const snapshotPath = resolve(process.cwd(), "build", "snapshot", "snapshot.json");
if (existsSync(snapshotPath)) {
  const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8")) as ConfigSnapshot;
  for (const release of snapshot.releases) {
    if (release.effectiveStatus === "draft") draftPreviewPaths.add(release.releasePagePath);
  }
}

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
    sitemap({
      filter: (page) => {
        const path = new URL(page).pathname;
        return !draftPreviewPaths.has(path);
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
