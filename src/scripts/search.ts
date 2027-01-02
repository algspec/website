// Progressively enhances the alphabetical catalog page with lazy local search, ranked results and URL-backed filters.
// Not responsible for catalog generation, server rendering or comparison selection storage.
// Loaded by pages/specs/index.astro.
import type { SearchIndex, SearchRecord } from "../lib/types.ts";
import {
  activeFilterCount,
  emptyFilters,
  FACET_KEYS,
  searchRecords,
  type FacetKey,
  type SearchFilters,
  type SearchOutcome,
} from "../lib/search.ts";

const form = document.querySelector<HTMLFormElement>("#catalog-search-form");
const searchInput = document.querySelector<HTMLInputElement>("#catalog-search");
const filterForm = document.querySelector<HTMLFormElement>("#filter-form");
const resultCount = document.querySelector<HTMLElement>("#result-count");
const feedback = document.querySelector<HTMLElement>("#search-feedback");
const partialNotice = document.querySelector<HTMLElement>("#partial-notice");
const noResults = document.querySelector<HTMLElement>("#no-results");
const activeFilters = document.querySelector<HTMLElement>("#active-filters");
const retryButton = document.querySelector<HTMLButtonElement>("#search-retry");
const filterCount = document.querySelector<HTMLElement>("#active-count");
const disclosure = document.querySelector<HTMLDetailsElement>("#filter-disclosure");
const desktop = window.matchMedia("(min-width: 64rem)");
function setFilterLayout(): void {
  if (disclosure) disclosure.open = desktop.matches;
}
setFilterLayout();
desktop.addEventListener("change", setFilterLayout);

function focusResults(): void {
  const target = document.querySelector<HTMLElement>("#results-heading");
  target?.focus({ preventScroll: true });
  // Keep the match count and collapsed filters in view on phones.
  const start =
    !desktop.matches && !disclosure?.open && !activeFilters?.childElementCount
      ? resultCount
      : target;
  start?.scrollIntoView({ block: "start" });
}

// Preserve the query fragment when skipping from the form to its results.
document.querySelector("#skip-results")?.addEventListener("click", (event) => {
  event.preventDefault();
  focusResults();
});
const groups = {
  reviewed: document.querySelector<HTMLElement>('[data-result-group="reviewed"]'),
  drafts: document.querySelector<HTMLElement>('[data-result-group="drafts"]'),
  other: document.querySelector<HTMLElement>('[data-result-group="other"]'),
};
const lists = {
  reviewed: document.querySelector<HTMLOListElement>('[data-result-list="reviewed"]'),
  drafts: document.querySelector<HTMLOListElement>('[data-result-list="drafts"]'),
  other: document.querySelector<HTMLOListElement>('[data-result-list="other"]'),
};

let index: SearchIndex | null = null;
let loading: Promise<void> | null = null;
let loadFailed = false;
let debounceTimer: number | undefined;

const facetLabels: Record<FacetKey, string> = {
  task: "Task",
  domain: "Domain",
  technique: "Technique",
  execution: "Execution",
  property: "Properties",
  implementation: "Implementation difficulty",
  status: "Status",
  evidence: "Evidence basis",
};
const pageSnapshot =
  document.querySelector<HTMLMetaElement>('meta[name="algspec-snapshot"]')?.content ?? "";

function readQuery(): string {
  const hash = window.location.hash.replace(/^#/, "");
  if (hash.startsWith("q=")) {
    const raw = hash.slice(2).replaceAll("+", " ");
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return new URLSearchParams(window.location.search).get("q") ?? "";
}

function readFilters(): SearchFilters {
  const params = new URLSearchParams(window.location.search);
  const filters = emptyFilters();
  for (const key of FACET_KEYS) {
    const raw = params.getAll(key);
    if (key === "property") raw.push(...params.getAll("properties"));
    filters[key] = [...new Set(raw.filter((value) => value.length > 0))];
  }
  return filters;
}

function writeLocation(query: string, filters: SearchFilters): void {
  const params = new URLSearchParams();
  for (const key of FACET_KEYS) {
    for (const value of filters[key]) params.append(key, value);
  }
  const queryString = params.toString();
  const hash = query.length > 0 ? `#q=${encodeURIComponent(query)}` : "";
  const url = `${window.location.pathname}${queryString ? `?${queryString}` : ""}${hash}`;
  window.history.replaceState(null, "", url);
}

function syncControls(query: string, filters: SearchFilters): void {
  if (searchInput) searchInput.value = query;
  if (!filterForm) return;
  for (const input of filterForm.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    const key = input.name as FacetKey;
    input.checked = FACET_KEYS.includes(key) && filters[key].includes(input.value);
  }
}

function renderActiveFilters(filters: SearchFilters, reload: () => void): void {
  const count = activeFilterCount(filters);
  if (filterCount) filterCount.textContent = count ? ` (${count} active)` : "";
  if (!activeFilters) return;
  activeFilters.replaceChildren();
  for (const key of FACET_KEYS) {
    for (const value of filters[key]) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "tag";
      chip.textContent = `${facetLabels[key]}: ${value} ×`;
      chip.setAttribute("aria-label", `Remove filter ${facetLabels[key]} ${value}`);
      chip.addEventListener("click", () => {
        filters[key] = filters[key].filter((item) => item !== value);
        writeLocation(readQuery(), filters);
        syncControls(readQuery(), filters);
        reload();
      });
      activeFilters.append(chip);
    }
  }
}

function groupOf(record: SearchRecord): keyof typeof groups {
  if (["reviewed", "reproduced", "published"].includes(record.effectiveStatus)) return "reviewed";
  if (record.effectiveStatus === "draft") return "drafts";
  return "other";
}

function evidenceText(basis: SearchRecord["evidenceBasis"]): string {
  if (basis === "reproduced") return "Reproduced evidence";
  if (basis === "editorial-review") return "Editorial review only";
  if (basis === "ai-tested") return "AI tested";
  return "Unreviewed draft/entry";
}

function statusWords(record: SearchRecord): string {
  if (record.effectiveStatus === "draft" && (record.format === "1.3" || record.format === "1.4"))
    return "Draft · Ready to use";
  if (record.effectiveStatus === "published") return "Published · AI tested";
  const words: Record<string, string> = {
    draft: "Draft — not independently reviewed",
    reviewed: "Reviewed",
    reproduced: "Reproduced",
    withdrawn: "Withdrawn",
    unavailable: "No selected release",
  };
  return words[record.effectiveStatus] ?? record.effectiveStatus;
}

function versionText(record: SearchRecord): string {
  return record.version ? `v${record.version}` : "No selected release";
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderResult(record: SearchRecord, matchReason: string | null): HTMLLIElement {
  const item = element("li", "result-item");
  item.dataset.resultId = record.id;
  const title = element("h3", "result-title");
  const titleLink = element("a", undefined, record.title);
  titleLink.href = record.selected ? (record.releasePagePath ?? record.pagePath) : record.pagePath;
  title.append(titleLink);
  item.append(title);

  const meta = element("p", "meta-line");
  const version = element("span");
  const strong = element("strong", undefined, versionText(record));
  version.append(strong);
  meta.append(version);
  const status = element("span", "status-badge");
  status.dataset.status = record.effectiveStatus;
  const warning =
    record.effectiveStatus === "withdrawn" ||
    (record.effectiveStatus === "draft" && record.format !== "1.3" && record.format !== "1.4");
  const storedSuffix =
    record.status && record.status !== record.effectiveStatus
      ? ` (stored status: ${record.status})`
      : "";
  status.textContent = `${warning ? "⚠ " : "✓ "}${statusWords(record)}${storedSuffix}`;
  meta.append(status);
  if (record.effectiveStatus !== "draft" && record.format !== "1.3" && record.format !== "1.4")
    meta.append(element("span", undefined, evidenceText(record.evidenceBasis)));
  if (record.recommendation === "recommended")
    meta.append(element("span", undefined, "Current recommendation"));
  item.append(meta);

  if (matchReason) {
    const reason = element("p", "small");
    reason.append(element("strong", undefined, "Match reason: "));
    reason.append(document.createTextNode(matchReason));
    item.append(reason);
  }
  if (record.supersession === "partial" || record.supersession === "general") {
    item.append(
      element(
        "p",
        "small muted",
        `Supersession caveat: ${record.supersession === "partial" ? "a newer method is preferred for named workloads" : "a newer method is preferred across ordinary target workloads"}.`,
      ),
    );
  }

  if (record.effectiveStatus === "withdrawn") {
    const warning = element("p", "small");
    warning.append(element("strong", undefined, "Withdrawn release: "));
    warning.append(
      document.createTextNode(
        "open the current page for the withdrawal notice, replacement advice and history. No replacement is substituted here.",
      ),
    );
    item.append(warning);
  }

  const fields = element("dl", "result-fields");
  const addField = (label: string, value: string): void => {
    fields.append(element("dt", undefined, label));
    fields.append(element("dd", undefined, value));
  };
  addField("Problem", record.problem);
  addField("Selection advice", record.condition);
  addField("Main drawback", record.drawback);
  item.append(fields);

  const links = element("p", "small");
  const history = element("a", undefined, "History and current status");
  history.href = `/specs/${record.id}/`;
  links.append(history);
  if (record.selected && record.releasePagePath) {
    links.append(document.createTextNode(" · "));
    const release = element("a", undefined, "Exact release page");
    release.href = record.releasePagePath;
    links.append(release);
  }
  if (record.selected && record.tomlPath) {
    links.append(document.createTextNode(" · "));
    const toml = element("a", undefined, "Exact TOML");
    toml.href = record.tomlPath;
    links.append(toml);
  }
  item.append(links);

  if (record.selected && record.version) {
    const label = element("label", "compare-check");
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.dataset.compareKey = `${record.id}@${record.version}`;
    checkbox.dataset.compareLabel = `${record.title} ${record.version}`;
    const text = element("span");
    text.append(document.createTextNode("Add "));
    text.append(element("code", undefined, `${record.id}@${record.version}`));
    text.append(document.createTextNode(" to comparison"));
    label.append(checkbox, text);
    item.append(label);
  } else {
    item.append(
      element(
        "p",
        "small muted",
        "No selected release is available for comparison; use the current explanation and release history.",
      ),
    );
  }
  return item;
}

function renderOutcome(
  records: SearchRecord[],
  outcome: SearchOutcome,
  filters: SearchFilters,
): void {
  for (const key of ["reviewed", "drafts", "other"] as const) {
    const list = lists[key];
    const group = groups[key];
    if (!list || !group) continue;
    list.replaceChildren();
    const matches = outcome.results.filter((match) => groupOf(match.record) === key);
    for (const match of matches) list.append(renderResult(match.record, match.matchReason));
    const note = group.querySelector<HTMLElement>("[data-empty-note]");
    const hasAny = matches.length > 0;
    if (note) note.hidden = hasAny;
    list.hidden = !hasAny;
    group.hidden = !hasAny;
  }
  if (partialNotice) {
    partialNotice.hidden = !outcome.partial;
    partialNotice.replaceChildren();
    if (outcome.partial) {
      partialNotice.append(element("strong", undefined, "Partial matches only. "));
      partialNotice.append(
        document.createTextNode(
          `No entry matched all ${outcome.tokens.length} query token${outcome.tokens.length === 1 ? "" : "s"} with the active filters. These entries matched some terms; remove a filter or shorten the query to broaden the search.`,
        ),
      );
    }
  }
  if (noResults) noResults.hidden = outcome.results.length > 0;
  const proposeLink = document.querySelector<HTMLAnchorElement>("#propose-query-link");
  if (proposeLink) {
    const trimmed = outcome.query.trim();
    proposeLink.href = trimmed
      ? `/contribute/?intent=proposal&problem=${encodeURIComponent(trimmed)}#report-form`
      : "/contribute/?intent=proposal#report-form";
  }
  if (resultCount) {
    resultCount.replaceChildren();
    resultCount.append(element("strong", undefined, String(outcome.results.length)));
    resultCount.append(
      document.createTextNode(` matching record${outcome.results.length === 1 ? "" : "s"}`),
    );
  }
  if (feedback) feedback.textContent = "";
  renderActiveFilters(filters, () => applyCurrentLocation(records));
  document.dispatchEvent(new CustomEvent("algspec:results-rendered"));
}

function showLoadFailure(mismatch = false): void {
  loadFailed = true;
  if (feedback)
    feedback.textContent = mismatch
      ? "The search index snapshot did not match this page after a revalidation retry. Reload to recover; the static alphabetical index remains available and no mixed selections were applied."
      : "Search index failed to load. The complete alphabetical index remains available.";
  if (retryButton) retryButton.hidden = false;
  if (mismatch) {
    const notice = document.querySelector<HTMLElement>("#partial-notice");
    if (notice) {
      notice.hidden = false;
      notice.replaceChildren();
      notice.append(element("strong", undefined, "Snapshot mismatch. "));
      notice.append(
        document.createTextNode(
          "The page and local search index come from different builds. Reload the page before searching; the server-rendered alphabetical index is still usable.",
        ),
      );
    }
  }
}

async function fetchSearchIndex(noStore: boolean): Promise<SearchIndex> {
  const response = await fetch("/data/v1/search-index.json", {
    headers: { Accept: "application/json" },
    ...(noStore ? { cache: "no-store" as const } : {}),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const value = (await response.json()) as SearchIndex;
  if (!Array.isArray(value.records)) throw new Error("Malformed search index");
  if (pageSnapshot && value.snapshot !== pageSnapshot) throw new Error("snapshot-mismatch");
  return value;
}

async function loadIndex(): Promise<boolean> {
  if (index) return true;
  if (!loading) {
    loading = fetchSearchIndex(false)
      .catch(async (error) => {
        if (error instanceof Error && error.message === "snapshot-mismatch") {
          return await fetchSearchIndex(true);
        }
        throw error;
      })
      .then((value) => {
        index = value;
        loadFailed = false;
        if (retryButton) retryButton.hidden = true;
      })
      .catch((error) => {
        showLoadFailure(error instanceof Error && error.message === "snapshot-mismatch");
      })
      .finally(() => {
        loading = null;
      });
  }
  await loading;
  return index !== null;
}

async function applyCurrentLocation(records: SearchRecord[]): Promise<void> {
  const query = readQuery();
  const filters = readFilters();
  syncControls(query, filters);
  if (loadFailed && !index) {
    showLoadFailure();
    return;
  }
  const loaded = await loadIndex();
  if (!loaded) return;
  const outcome = searchRecords(index?.records ?? records, query, filters);
  if (
    outcome.results.length === 0 &&
    outcome.query.trim().length === 0 &&
    activeFilterCount(filters) === 0
  ) {
    renderAlphabeticalFromIndex(records);
    return;
  }
  renderOutcome(records, outcome, filters);
}

function renderAlphabeticalFromIndex(records: SearchRecord[]): void {
  const outcome: SearchOutcome = {
    query: "",
    tokens: [],
    partial: false,
    results: records
      .map((record) => ({
        record,
        exactRank: null,
        matchedTokens: 0,
        totalWeight: 0,
        aliasReason: null,
        matchReason: null,
        matchDetails: [],
      }))
      .sort(
        (left, right) =>
          left.record.title.localeCompare(right.record.title, "en") ||
          left.record.id.localeCompare(right.record.id, "en"),
      ),
  };
  renderOutcome(records, outcome, emptyFilters());
}

function readStaticRecords(): SearchRecord[] {
  // The generated index is the source of truth; this fallback comes only from server-rendered data attributes if fetch fails.
  const items = document.querySelectorAll<HTMLElement>(".result-item[data-result-id]");
  const ids = [
    ...new Set(
      Array.from(items)
        .map((item) => item.dataset.resultId ?? "")
        .filter(Boolean),
    ),
  ];
  return ids.map((id) => ({
    id,
    title: id,
    aliases: [],
    version: null,
    selected: false,
    recommendation: "none" as const,
    status: "unavailable",
    effectiveStatus: "unavailable",
    evidenceBasis: "unreviewed" as const,
    kind: "unknown",
    summary: "",
    problem: "Search index unavailable; use the alphabetical list.",
    condition: "",
    drawback: "",
    domains: [],
    tasks: [],
    resolvedTasks: [],
    taskLabels: [],
    taskPhrases: [],
    techniques: [],
    execution: [],
    properties: [],
    implementation: "unspecified",
    reviewStatus: "unavailable",
    updated: "",
    pagePath: `/specs/${id}/`,
    releasePagePath: null,
    tomlPath: null,
    aliasPath: `/specs/${id}.toml`,
    license: "",
    supersession: "unknown",
    discoveryProblems: [],
    searchTerms: [],
    commonApplications: [],
    selectionAdvice: "",
    assessmentText: "",
    capabilities: {},
    searchFields: {
      title: id,
      aliases: [],
      tasks: [],
      taskPhrases: [],
      problems: [],
      searchTerms: [],
      techniques: [],
      domains: [],
      summary: "",
      applications: [],
      selectionAdvice: "",
      assessmentText: "",
    },
  }));
}

const staticRecords = readStaticRecords();

async function searchAndShowResults(): Promise<void> {
  const query = readQuery();
  await applyCurrentLocation(staticRecords);
  if (!loadFailed && query === readQuery() && query === searchInput?.value) {
    if (disclosure && !desktop.matches) disclosure.open = false;
    focusResults();
  }
}

form?.addEventListener("submit", (event) => {
  event.preventDefault();
  window.clearTimeout(debounceTimer);
  const query = searchInput?.value ?? "";
  const filters = readFilters();
  writeLocation(query, filters);
  void searchAndShowResults();
});

searchInput?.addEventListener("input", () => {
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    const query = searchInput?.value ?? "";
    writeLocation(query, readFilters());
    void applyCurrentLocation(staticRecords);
  }, 160);
});

filterForm?.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.type !== "checkbox") return;
  const key = target.name as FacetKey;
  if (!FACET_KEYS.includes(key)) return;
  const filters = readFilters();
  if (target.checked) filters[key] = [...new Set([...filters[key], target.value])];
  else filters[key] = filters[key].filter((value) => value !== target.value);
  writeLocation(readQuery(), filters);
  void applyCurrentLocation(staticRecords);
});

const resetFilters = (): void => {
  const query = readQuery();
  writeLocation(query, emptyFilters());
  void applyCurrentLocation(staticRecords);
};
document.querySelector("#clear-filters")?.addEventListener("click", resetFilters);
document.querySelector("#clear-filters-inline")?.addEventListener("click", resetFilters);
retryButton?.addEventListener("click", () => {
  loadFailed = false;
  index = null;
  if (retryButton) retryButton.hidden = true;
  void applyCurrentLocation(staticRecords);
});

window.addEventListener("hashchange", () => {
  void applyCurrentLocation(staticRecords);
});
window.addEventListener("popstate", () => {
  void applyCurrentLocation(staticRecords);
});

const initialQuery = readQuery();
const initialFilters = readFilters();
if (initialQuery.trim().length > 0 || activeFilterCount(initialFilters) > 0) {
  if (initialQuery.trim()) void searchAndShowResults();
  else void applyCurrentLocation(staticRecords);
} else {
  renderActiveFilters(initialFilters, () => applyCurrentLocation(staticRecords));
}

// Keep comparison checkbox state synced after the client renderer replaces list nodes.
document.addEventListener("algspec:results-rendered", () => {
  window.dispatchEvent(new CustomEvent("algspec:sync-compare"));
});
