# AlgSpec website — agent guide

- Read `README.md` for architecture and deployment. The Node.js validator in `../specs` owns TOML parsing, edition/catalog semantics, path generation and the snapshot schema; this repo renders and stages its snapshot. Never duplicate cross-field rules in TypeScript or browser "preliminary checks". Unknown snapshot schemas fail the build.
- Toolchain: Node `26.7.0` (`.node-version`), pnpm `12.29.0` (`packageManager`), and the locked Node dependencies of the specs checkout (`../specs` or `ALGSPEC_SPECS_DIR`). Install with `pnpm install --frozen-lockfile` in both repositories; pnpm build-script approvals live in `pnpm-workspace.yaml`.

## Commands

- Full build from sibling checkouts: `pnpm build` — validator → `astro check` → Astro into `build/staging` → artifact assembly/verification → promotes to `dist/`. A failure preserves the previous `dist/`. Never deploy `build/staging` or bypass verification.
- Dev server and specs watcher: `pnpm dev`. Invalid specs keep the last valid snapshot with a stale-data warning. Astro 7 dev daemonizes when spawned non-interactively; stop it with `pnpm exec astro dev stop` (the dev script does this on SIGINT).
- Preview verified `dist/`: `pnpm preview` (port 4321). It loads the snapshot at startup, so restart it after a snapshot rebuild. It mirrors aliases/headers/404s locally; Cloudflare Pages previews remain authoritative for host behavior.
- Re-verify existing staging and promote without rebuilding: `pnpm verify`.
- Unit tests: `pnpm exec vitest run tests/unit` (fast). `pnpm test` reruns `prepare:specs` first, so it also needs the specs checkout and its installed dependencies.
- Browser tests: run `pnpm build` first, install Chromium once with `pnpm exec playwright install chromium`, then `pnpm exec playwright test`. The suite includes 30 visual baselines in `tests/e2e/visual.spec.ts-snapshots/`; update them only after an approved UI change with `pnpm exec playwright test tests/e2e/visual.spec.ts --update-snapshots`.
- Formatting: `pnpm format:check` (Prettier skips `.astro` files).
- Update trusted inventory after a verified production deployment that added releases: `pnpm inventory:update`, then merge the inventory change through the protected website branch. The script refuses to rewrite an existing release entry.
- Post-deploy smoke locally: `node scripts/smoke.mjs --base http://127.0.0.1:4321 --snapshot build/snapshot/snapshot.json`.

## Invariants an agent will break

- Original TOML bytes are copied after Astro builds. `/specs/<id>.toml` is a 302 alias only when a recommendation exists, otherwise 404 with `no-store`. One generated Pages advanced-mode `_worker.js` owns all TOML aliases/pinned headers, task synonym redirects and canonical current comparison paths; `_headers` contains only the shared security rule. Do not add competing redirects/header rules or hand-edit generated hosting files.
- Snapshot schema 2 is the boundary from the Node validator. The website must reject unknown schemas and keep one opaque snapshot id across HTML meta tags, search index, comparison records, discovery indexes and `/data/v1/` outputs. Never join records from different snapshots; retry once with revalidation and keep static content available.
- Release page canonical links are self-referential; `spec.canonical_url` always identifies the original TOML. Never substitute one for the other.
- Search ranking/filtering is pure code in `src/lib/search.ts`, shared by the browser and build-time homepage query checks; capability state/filter parsing is pure code in `src/lib/compare-data.ts`. Render contributor text via DOM text nodes, never `innerHTML`.
- Format navigation points to `/formats/1.2/`; 1.1 and 1.0 references remain under their own paths. Legacy published releases are never rewritten.
- Design tokens live once in `src/styles/theme.css`; widths and layout in `src/styles/global.css`. Hard-coded brand palette values drift from contrast checks.
- Generated paths (`/specs/`, `/data/`, `/tasks/`, `/formats/`, root `catalog.json`/`relationships.json`/`tasks.json`/`taxonomy.json`, files under `build/generated/`) are build-owned. `public/` is only site-owned static files; never put snapshots, release TOML, generated data or credentials there. Editorial reports stay under `build/reports/` and are never uploaded.
- The contact email is intentionally optional via `PUBLIC_CORRECTION_EMAIL`; do not invent or announce an address before a monitored inbox exists.
