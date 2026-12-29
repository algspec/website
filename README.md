# AlgSpec website

This repository owns the presentation and release pipeline for [algspec.org](https://algspec.org). The companion [`algspec/specs`](https://github.com/algspec/specs) repository owns the algorithm collection, format standard, templates and C# validator. The build workspace is temporary; there is no parent Git repository, submodule pointer or mirrored collection to maintain.

The site is static HTML with a local browser search index. The public `/specs/` prefix belongs to algspec.org: Astro renders current and exact-release pages, and the build copies original TOML bytes into that namespace. A visitor never needs GitHub access to read a specification or retrieve its original bytes. Cloudflare Pages Direct Upload serves the verified `dist/` output after GitHub Actions has checked out both repositories at pinned commits.

## Local prerequisites and setup

- Node `26.7.0` (`.node-version`; `package.json` requires `>=22.23.4`)
- pnpm `12.29.0` (pinned in `packageManager` and the lockfile)
- .NET SDK selected by `../specs/global.json` (currently the .NET 11 SDK)

```bash
mkdir -p ~/projects/algspec
cd ~/projects/algspec
git clone https://github.com/algspec/website.git
git clone https://github.com/algspec/specs.git
cd website
pnpm install --frozen-lockfile
pnpm dev
```

The collection resolves from `ALGSPEC_SPECS_DIR` or, by default, `../specs` relative to this repository. An absolute path (for example a separate specs worktree) is accepted. The resolved path is printed at startup. If the collection is absent, the scripts explain how to clone it; they never fetch another revision silently.

| Command                                                    | Behaviour                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dotnet run --project validator -- validate .` in `specs/` | Validates a specs-only checkout offline. Each finding includes file, path, message and expected/actual values where available. A content contributor needs only that checkout and .NET.                                                                                                                   |
| `pnpm dev`                                                 | Runs `scripts/prepare-specs.ts` once, starts Astro dev and watches `entries`, `catalog`, `formats`, `guides`, `needs` and `templates` outside the Astro root. Debounced saves regenerate one snapshot. Invalid input keeps the previous valid snapshot visible with a stale-data warning and diagnostics. |
| `pnpm build`                                               | Cleans staging, validates, type-checks, builds Astro into `build/staging`, copies original TOML and derived artifacts, verifies the output and promotes it to `dist/`. Any validation, build or verification failure leaves the previous `dist/` in place.                                                |
| `pnpm preview`                                             | Serves verified `dist/` with a small local server that mirrors alias 302s, missing-alias 404s with `no-store`, pinned attachment headers, HEAD and real 404 pages. Cloudflare Pages previews remain authoritative for edge/host behaviour.                                                                |
| `pnpm check`                                               | Runs `astro check` (Astro and TypeScript diagnostics).                                                                                                                                                                                                                                                    |
| `pnpm test`                                                | Runs `prepare:specs` and Vitest unit tests for search, derivation, fixtures, agent context and format anchors.                                                                                                                                                                                            |
| `pnpm test:e2e`                                            | Runs Playwright Chromium journeys against the preview server after `pnpm build`.                                                                                                                                                                                                                          |
| `pnpm verify` / `node scripts/verify-build.ts`             | Re-verifies an existing staging build and promotes it to `dist/` without rebuilding.                                                                                                                                                                                                                      |

Build-time data flow:

1. `scripts/prepare-specs.ts` runs the C# validator (`dotnet run --project "$ALGSPEC_SPECS_DIR/validator" -- validate ... --snapshot build/snapshot --inventory inventory/published-releases.json`). The validator owns TOML parsing, edition rules, catalog policy, inventory protection and path generation. The trusted inventory lives in this protected repository, outside the specs pull request change set, so a specs proposal cannot whitelist changed release bytes.
2. The typed snapshot at `build/snapshot/snapshot.json` is schema version 1. Unknown snapshot schemas fail the build. `build/snapshot/dev-status.json` carries the local stale-preview warning.
3. The prepare script regenerates: `/data/v1/search-index.json`, `/data/v1/catalog.json`, `/data/v1/<id>/<version>.json`, derived `spec.md`, `cases.jsonl`, hosting rules and copied templates/guide/need inputs under `build/generated/`. It checks every homepage suggested query against the generated search index. The homepage fixture is validated at build; a missing or changed fixture is flagged for editorial review rather than causing a substitution.
4. Astro renders the static pages into `build/staging`. `scripts/lib/assemble.ts` copies generated artifacts and original TOML bytes from the pinned specs checkout, rejecting path escapes, collisions and digest mismatches.
5. `scripts/verify-build.ts` checks required routes, canonical URLs, release digests, redirect/header/Worker consistency, internal static references and forbidden leftover blog/theme content. It hashes the staging directory, writes `build/deployment-manifest.json`, removes the old `dist/` and promotes staging to `dist/`. A failed verification never replaces `dist/`.

## Route and component ownership

`site` is `https://algspec.org`, output is static, and HTML uses directory-style URLs.

| Route/module                                                                               | Owner and data                                                                                                                               |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/pages/index.astro`                                                                    | Homepage: search, problem guides, live examples, verified sliding-argmax tie fixture and rotated editorial need.                             |
| `src/pages/specs/index.astro`                                                              | Alphabetical catalog index and filter controls; progressively enhanced by lazy local search.                                                 |
| `src/pages/specs/[id]/index.astro`                                                         | Current decision page for every catalog ID and release-only ID, including no-recommendation explanations and history.                        |
| `src/pages/specs/[id]/[version]/index.astro`                                               | Exact release with identity, notices, primary download, agent copy, performance, contract, method, verification, evidence and return paths.  |
| `src/pages/formats/[edition]/index.astro`, `src/pages/formats/1.0/index.astro`             | Format 1.1 field reference with stable field/section anchors and the historical format 1.0 edition landing page; shared edition selector.    |
| `src/pages/compare/index.astro`                                                            | Compare shell and no-script browse instructions; client module resolves `a`, `b`, `c` keys and fetches only validated local release records. |
| `src/pages/problems/[slug].astro`, `contribute/`, `needs/`, `about.astro` and policy pages | Curated guides, local report builder, self-identifying authoring workspace, open needs and policy prose.                                     |
| `src/pages/404.astro`                                                                      | Shared shell with recovery links. The host must return status 404 for unknown paths.                                                         |
| `src/pages/rss.xml.ts`                                                                     | Feed of selected releases and catalog notices. Draft release pages are excluded from the primary sitemap.                                    |

Shared layouts/components: `BaseLayout` (single main landmark, metadata, skip link, theme initialization, stale-dev warning), `ReferenceLayout`, `ProseLayout`, `ReleaseIdentity`, `StatusBadge`, `NoticeList`, `DownloadLinks`, `AgentCopy`, `PerformanceScenario`, `CaseBlock`, `CorrectionLink` and `ResultItem`.

## Local search and browser behaviour

`src/lib/search.ts` is pure and shared by the build and browser. It normalizes with Unicode NFKC, lowercase and collapsed whitespace, tokenizes hyphenated names in both whole and split forms and ranks exact ID, title and alias matches first. For remaining entries it sums each distinct query token once at its highest matching weight (8 title/alias, 5 task/technique, 3 domain/summary, 1 application), prefers matched-token count over total weight and breaks ties by evidence status then stable ID. All tokens are required initially; if none match, partial matches are clearly labeled and individual filters remain removable. Values in one facet combine with OR; different facets combine with AND; missing optional values never satisfy a positive filter.

- Free-text queries live in the URL fragment (`/specs/#q=…`); public filter IDs and compare keys use query parameters. The search index is fetched on demand; if loading fails, the server-rendered alphabetical list remains and Retry is offered.
- Search result rendering uses DOM text nodes, never `innerHTML`; contributor text is escaped.
- Draft previews live in a separate result section. Withdrawn or unavailable IDs link to their current explanation and history and have no comparison checkbox. Published drafts are labeled as non-recommendations.
- Compare selections persist exact `id@version` keys in local storage (if available) and never consult the current recommendation when resolving a shared comparison URL. Unknown keys produce an explanation and no nearby substitution. Release JSON must match the requested key.
- Release pages render the full contract in HTML, so reading, anchors, downloads and correction links work with JavaScript disabled. The agent-copy preview is selectable and has a download link when the Clipboard API fails. Copying happens locally and never contacts an AI provider.
- Report and authoring forms preserve the selected release context, keep uploaded original bytes available, show a line diff before applying an identity-header change and label browser TOML checks as **Preliminary checks**, never conformance. They transfer only short public identifiers in GitHub issue URLs; the report body is pasted by the author. No automatic submission is claimed.

## Accessibility, theme and print

`src/styles/theme.css` defines the Fast Code Guru-derived light/dark tokens once (`#FDF5E6`/`#2E1B0E` backgrounds, `#353538`/`#EAEDF3` text, `#1158D1`/`#617BFF` accents, `#7CADFF`/`#303F8A` decorative rules). The system monospace stack is used throughout. `src/styles/global.css` maps tokens to Tailwind utilities and defines reading/browse/compare widths, the reference layout with a 14 rem contents column at ≥80 rem, print styles and the narrow navigation disclosure. Prose typography is scoped in `src/styles/typography.css` so it cannot restyle tables, controls or notices.

- The pre-paint inline script in `BaseLayout` reads a saved theme or system preference; all storage accesses catch failures, so the switch still works for the current page when storage throws.
- Controls use contrasting outlines; focus is a persistent 2 px accent outline. Status is an icon plus a word. Links inside notices use a separate token to keep contrast on tinted dark surfaces.
- At ≤320 CSS px there is no page-level horizontal scrolling; code, tables and comparison data scroll inside labeled regions. The mobile header uses a native `<details>` disclosure while search and theme remain directly available. Without JavaScript the native links and content remain usable.
- Print uses white background and dark text, removes navigation/actions/contents, retains notices, release identity, source/digest details and wraps code. `prefers-reduced-motion` is respected.

## Repository map

| Path                                                                                                                                                                                                           | Purpose                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/pages/`, `src/layouts/`, `src/components/`, `src/styles/`, `src/scripts/`, `src/lib/`, `src/data/`                                                                                                        | Routes, adapted AstroPaper shell, design tokens, browser modules and build-time data helpers.                                                                                                                    |
| `public/`                                                                                                                                                                                                      | Site-owned static files: `brand/` logo kit (light/dark/mono SVG and PNG plus icon versions), root favicons, `robots.txt`, `site.webmanifest`. Generated `/specs/` and `/data/` paths are reserved for the build. |
| `scripts/prepare-specs.ts`, `scripts/build.ts`, `scripts/dev.ts`, `scripts/preview.ts`, `scripts/smoke.mjs`, `scripts/production-resolve.mjs`, `scripts/record-deployment.mjs`, `scripts/update-inventory.mjs` | Validation orchestration, artifact derivation, assembly/verification, local preview, smoke tests and production helpers.                                                                                         |
| `tests/unit/`, `tests/e2e/`                                                                                                                                                                                    | Vitest unit tests and Playwright functional/visual tests.                                                                                                                                                        |
| `inventory/published-releases.json`                                                                                                                                                                            | Trusted published-byte inventory (ID/version, byte count, SHA-256, public path, format), kept outside the specs change set.                                                                                      |
| `build/`, `dist/`                                                                                                                                                                                              | Ignored generated directories. Only verified `dist/` is uploaded; private manifests, logs and credentials stay out of `dist/`.                                                                                   |
| `THIRD-PARTY-NOTICES.md`, `THIRD-PARTY-AstroPaper-LICENSE.txt`, `LICENSE`                                                                                                                                      | Theme baseline attribution, upstream license and website MIT license.                                                                                                                                            |

## CI/CD and Cloudflare Pages setup

`.github/workflows/ci.yml` runs on pull requests and manual dispatch with `contents: read`, no deployment secrets: it checks out the website PR and approved specs `main`, builds, runs Vitest and Playwright, and uploads a read-only preview artifact that is never used as production input.

`.github/workflows/production.yml` runs on pushes to `website/main`, `repository_dispatch` (`specs-published`), manual dispatch and an hourly reconciliation schedule (`17 * * * *`), serialized by `concurrency: algspec-production` with `cancel-in-progress: false`.

1. **resolve** checks out trusted `main`, resolves protected heads independently from the GitHub API, verifies any notified specs commit belongs to the protected specs branch history and ignores the payload as a source of arbitrary checkout URLs/commands/targets. `website_sha` may be explicitly overridden only by an audited manual recovery input (logged as a warning and treated as a forced rebuild). An already deployed `website:specs` pair is skipped unless a rebuild is forced. The last pair is stored in the website repository Actions variable `LAST_DEPLOYED_PAIR`.
2. **build** checks out both repositories side by side at the resolved full commit IDs with `persist-credentials: false`, verifies actual `git rev-parse HEAD` values, installs locked dependencies, runs the full build, unit tests and Playwright, and uploads a `production-bundle` artifact.
3. **deploy** runs in the `production` GitHub environment. Only its Wrangler steps receive `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. It verifies the artifact digest, installs the pinned Wrangler `4.177.0` in a separate step without credentials, uploads to `staging`, tests the unique preview URL with `scripts/smoke.mjs`, rechecks both protected heads, queues a fresh run and aborts if the candidate became stale, then uploads the same verified artifact to `main`. It checks `https://algspec.org` independently, records the staging URL, production URL, commit pair, artifact digest, smoke results and Wrangler log excerpt, and updates `LAST_DEPLOYED_PAIR`. A staging failure leaves the existing production deployment untouched.

Repository/account configuration required once:

- Cloudflare Pages **Direct Upload** project named `algspec`; production branch `main`; custom domain `algspec.org`. No separate Git auto-publisher. Switching to native Git integration later requires a new project.
- Website repository environment `production` secrets: `CLOUDFLARE_API_TOKEN` (narrow Pages deployment scope) and `CLOUDFLARE_ACCOUNT_ID`. Website Actions variable `LAST_DEPLOYED_PAIR` (optional initial empty value).
- Specs repository variable `ALGSPEC_APP_ID` and secret `ALGSPEC_APP_PRIVATE_KEY` for a GitHub App installed only on `algspec/website` with Contents write (required for repository dispatch). The specs notification job only runs after trusted merges and receives no Cloudflare access. If the App is not configured, the specs workflow skips notification and the website hourly reconciliation still converges.

### Hosting rules and scale

`scripts/prepare-specs.ts` derives hosting rules from the same snapshot. With no recommendation, there is no `_redirects` file because no alias can redirect: `_headers` contains one shared security rule, one `Cache-Control: no-store` rule for every alias path (so a missing-recommendation 404 is not cached) and one immutable attachment rule per release. Counts are printed at preparation time. Pages evaluates redirects before headers, so a static `_redirects` redirect cannot be guaranteed to carry `no-store`.

When any recommendation exists, or when the static header rules would reach 100, preparation emits one Pages advanced-mode `_worker.js` with exact lookup tables and handles all TOML routes there instead of competing static TOML rules. Aliases return 302 with `no-store`, or 404 with `no-store` when no recommendation exists; pinned files use `env.ASSETS.fetch(request)`, preserve HEAD and failure statuses, and only successful responses receive the attachment/MIME/immutable headers. Never truncate the release inventory to fit static limits. `pnpm preview` mirrors this behavior locally from the same snapshot, and the production workflow smoke-tests the deployed staging URL before any production upload.

### Operations and recovery

| Symptom                                              | Response                                                                                                                                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Specs merged but site unchanged                      | Compare merged specs SHA with the last deployed pair. Check validation/dispatch and the receiving run; run **Production deployment** manually. Hourly reconciliation is a fallback with no guaranteed delivery time.                  |
| Invalid input, failed preview or incompatible schema | Promotion is blocked; the previous `dist/` and public site remain. Fix the source in its owning repository.                                                                                                                           |
| Interrupted upload or failed production smoke        | Inspect the active Pages deployment and public URLs before retrying. Preserve every file that went live; reconcile the inventory with the recorded candidate artifact.                                                                |
| Website regression                                   | Manually dispatch `production.yml` with the last compatible `website_sha` override and `force_rebuild=true`; the run is audited with a warning and builds against the latest protected specs/catalog.                                 |
| Incorrect recommendation or dangerous defect         | Publish an urgent catalog notice (withdrawal), clear recommendation and preview as needed, rebuild, verify alias 404/302 and release notices. If the normal build is broken, use the recovery path with the last working website SHA. |

Preserve all published files during recovery. A blanket rollback of a static deployment can erase newer releases or revive a withdrawn recommendation. The catalog notice is site metadata and never changes original TOML bytes.

After a verified production deployment that published new releases, a maintainer updates the trusted inventory from that deployment snapshot (`node scripts/update-inventory.mjs --snapshot build/snapshot/snapshot.json --inventory inventory/published-releases.json`, also available as `pnpm inventory:update`) and merges the change through the protected website branch. The script refuses to rewrite any existing release entry. Until that inventory change is merged, a newly published release is allowed as an addition but is not yet protected against byte changes; the deployment record names the exact snapshot and artifact digest to use.

## Theme baseline and licenses

Upstream AstroPaper baseline: `satnaing/astro-paper` commit `217c4e3362aa481951a6e1cc8ebde4a468f1074c` (2026-12-25), MIT. See `THIRD-PARTY-NOTICES.md` and `THIRD-PARTY-AstroPaper-LICENSE.txt`. The framework is pinned to Astro `7.5.4`; a newer theme checkout is never merged automatically.

Original website code is MIT-licensed (`LICENSE`). Newly contributed specifications use CC0-1.0 under the specs starter policy unless an editor approves another eligible license. Existing releases retain their embedded licenses and third-party terms.
