# AlgSpec website — agent guide

- Read `README.md` first. The C# validator in `../specs` owns TOML parsing, catalog policy and routes; this repository only renders and stages its snapshot. Do not duplicate schema rules in TypeScript.
- `pnpm build` runs validator → Astro check → Astro build into `build/staging` → artifact assembly → verification → `dist/`. Never deploy `build/staging` directly or bypass verification.
- `pnpm preview` serves `dist/` with local 302/404/header behavior. Cloudflare Pages previews remain authoritative.
- `pnpm test` requires `../specs` (or `ALGSPEC_SPECS_DIR`) and dotnet. `pnpm test:e2e` requires a prior `pnpm build` and `pnpm exec playwright install chromium`.
- Search ranking/filtering live in `src/lib/search.ts` and are shared with build-time homepage query checks. Keep DOM rendering on text nodes, not `innerHTML`.
- Design tokens live once in `src/styles/theme.css`; widths and layout in `src/styles/global.css`. Do not hard-code the brand palette in components.
- Generated paths (`/specs/`, `/data/`, generated files under `build/generated/`) are owned by the build. `public/` is only for site-owned static files.
- Never put credentials, generated JSON snapshots or release files inside `public/`.
