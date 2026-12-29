# Third-party notices and theme baseline

## AstroPaper

This website starts from a recorded revision of [AstroPaper](https://github.com/satnaing/astro-paper), MIT-licensed by Sat Naing. The shared shell, theme switch, focus/skip-link patterns and styling conventions were adapted; the blog routes, sample posts, tag/archive pages, Google font loading, Pagefind integration, author/reading-time/share controls and theme-author links were removed or replaced.

- Upstream revision: `217c4e3362aa481951a6e1cc8ebde4a468f1074c` (2026-12-25, theme v7.2.1 baseline).
- Upstream license: reproduced in `THIRD-PARTY-AstroPaper-LICENSE.txt`.
- Local changes: AlgSpec-specific design tokens, metadata, static routes, catalog data reader, local search, comparison, contribution workflow, release identity/notices/downloads, print and responsive behavior. The framework is pinned separately to Astro 7.5.4 in `package.json` and `pnpm-lock.yaml`; a newer AstroPaper checkout is never merged automatically.

## Other dependencies

Astro, Tailwind CSS, smol-toml and the packages in `pnpm-lock.yaml` retain their own licenses. They are fetched at build time only and are not vendored into published specification pages.
