# AlgSpec website — agent guide

- Two-repo split: this repo renders and stages; `../specs` (or `ALGSPEC_SPECS_DIR`) owns release TOML, catalog, `taxonomy/*.json`, versioned capability references, format docs and the authoritative Node.js validator. Never duplicate validation or cross-field rules in TypeScript/browser checks; unknown snapshot schema versions (currently `2`) fail the build. Read `README.md` for architecture and deployment.
- Toolchain pinned: Node `26.7.0` and pnpm `12.29.0`; run `pnpm install --frozen-lockfile` in both checkouts. `ALGSPEC_SPECS_DIR` accepts an absolute worktree path; never fetch another revision implicitly.

## Commands

- Full build: `pnpm build` (validator → `astro check` → Astro into `build/staging` → assemble → verify → promote `dist/`). Any failure leaves the previous `dist/` untouched; never deploy `build/staging` or bypass verification.
- Type/Astro check only: `pnpm check`. Regenerate snapshot/derived artifacts only: `pnpm prepare:specs`.
- Dev server + watcher: `pnpm dev` watches `entries`, `catalog` (including overlays), `taxonomy`, `capabilities`, `formats`, `guides`, `needs`, `templates`. Invalid specs keep the last valid snapshot with a stale-data warning. Astro 7 dev daemonizes when spawned non-interactively; stop it with `pnpm exec astro dev stop` (the dev script does this on SIGINT).
- Preview verified `dist/`: `pnpm preview` (port 4321; override with `PORT=4322 pnpm preview`). It executes the generated `dist/_worker.js` at startup, so restart after rebuilding. Cloudflare Pages previews remain authoritative for host behavior.
- Re-verify and promote existing staging without rebuilding: `pnpm verify`.
- Unit tests: `pnpm test` runs `prepare:specs` then Vitest. Fast path `pnpm exec vitest run tests/unit` still reads `build/snapshot/snapshot.json`.
- Browser tests: run `pnpm build` first, then `pnpm test:e2e`; it runs Playwright in the digest-pinned container in `scripts/playwright-container.mjs` and starts its own preview server there. Focus with `pnpm test:e2e tests/e2e/site.spec.ts -g "pattern"`. There are 30 visual baselines in `tests/e2e/visual.spec.ts-snapshots/`; update them only after an approved UI change with `pnpm visual:update`, never with host Playwright, and keep the pinned image digest synchronized with `@playwright/test`.
- Formatting: `pnpm format:check` (Prettier skips `.astro` files; supplied design docs are ignored). Smoke test: `node scripts/smoke.mjs --base http://127.0.0.1:4321 --snapshot build/snapshot/snapshot.json`.
- Inventory update: only after a verified production deployment that added releases, run `pnpm inventory:update` and merge the inventory change through the protected website branch. The script refuses to rewrite an existing release entry. Never deploy to production without explicit authorization; deployment belongs to the protected production workflow.

## Invariants and gotchas

- Original TOML bytes are copied after Astro builds. One generated Pages advanced-mode `_worker.js` owns the `/formats/latest/` and `/capabilities/latest/` redirects derived from specs symlinks, all `/specs/*.toml` aliases (302 with `no-store` only when recommended, otherwise 404 with `no-store`), pinned attachment headers, task synonym redirects and canonical `/compare/<ids>/` pages; `_headers` contains only the shared security rule. Do not add `_redirects` or competing static rules, and never hand-edit generated hosting files.
- `_worker.js` is generated from a template string in `src/lib/derive.ts`; escaping inside nested JavaScript template literals is fragile. After changing it, run `pnpm build && node --check dist/_worker.js`.
- Snapshot schema 2 and its opaque snapshot id are the boundary from the validator. The same id must appear in HTML meta tags, search index, comparison records, root discovery indexes (`catalog.json`, `relationships.json`, `tasks.json`, `taxonomy.json`) and `/data/v1/` outputs. Never join records from different snapshots: retry once with revalidation, keep static content visible, and let the Worker return a retryable 503.
- Release page canonical links are self-referential; `spec.canonical_url` always identifies the original TOML. Never substitute one for the other.
- `src/lib/search.ts` is pure ranking/filtering shared by browser and build-time homepage checks; `src/lib/compare-data.ts` owns pure capability states/filter parsing. Render contributor text through DOM text nodes, never `innerHTML`.
- General navigation and guidance use `/formats/latest/` and `/capabilities/latest/`. Pin release links, TOML headers, edition selectors, baselines and migrations to exact versions. Legacy published releases (1.0–1.2) are never rewritten; no bulk TOML migration.
- Design tokens live once in `src/styles/theme.css`; widths/layout in `src/styles/global.css` (including comparison responsive breakpoints at 56/72/80 rem). Hard-coded palette values drift from contrast checks.
- Build-owned paths include `/specs/`, `/data/`, `/tasks/`, `/formats/`, `/capabilities/`, the four root discovery JSON files and files under `build/generated/`. `public/` is only site-owned static files; never put snapshots, release TOML, generated data or credentials there. Editorial reports under `build/reports/` are never uploaded.
- The contact email is intentionally optional via `PUBLIC_CORRECTION_EMAIL`; do not invent or announce an address before a monitored inbox exists.
