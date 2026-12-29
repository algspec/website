// Validates exact release keys against the generated catalog, fetches only local release records and renders one responsive comparison table.
// Not responsible for altering release data, recommending replacements or inferring speedups across unrelated scenarios.
import type { SpecDocument } from "../lib/types.ts";

interface CatalogData {
  keys: string[];
  max: number;
  current: Record<string, string>;
}
interface ReleaseApi {
  release: {
    id: string;
    version: string;
    effectiveStatus: string;
    status: string;
    pagePath: string;
    tomlPath: string;
    sha256: string;
  };
  site: {
    recommended: boolean;
    preview: boolean;
    selected: boolean;
    notices: Array<{ severity: string; reason: string }>;
  };
  document: SpecDocument;
}
interface SelectedRelease {
  key: string;
  api: ReleaseApi;
}

const catalogNode = document.querySelector<HTMLScriptElement>("#compare-catalog-data");
const output = document.querySelector<HTMLElement>("#compare-output");
const errors = document.querySelector<HTMLElement>("#compare-errors");
const status = document.querySelector<HTMLElement>("#compare-status");
const empty = document.querySelector<HTMLElement>("#compare-empty");
const retry = document.querySelector<HTMLButtonElement>("#compare-retry");

const catalog = catalogNode?.textContent
  ? (JSON.parse(catalogNode.textContent) as CatalogData)
  : { keys: [], max: 3, current: {} };
const validKeys = new Set(catalog.keys);

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

function addList(parent: HTMLElement, values: string[] | undefined): void {
  if (!values || values.length === 0) {
    parent.append(el("p", "Unspecified", "small muted"));
    return;
  }
  const list = el("ul", undefined, "small");
  for (const value of values) list.append(el("li", value));
  parent.append(list);
}

function addBlock(parent: HTMLElement, heading: string, text: string | undefined): void {
  if (!text) {
    parent.append(el("p", `${heading}: Unspecified.`, "small muted"));
    return;
  }
  const p = el("p", undefined, "small");
  p.append(el("strong", `${heading}: `), document.createTextNode(text));
  parent.append(p);
}

function certaintyLabel(value: string): string {
  if (value === "unknown") return "Unknown — the history was not established";
  if (value === "none-known") return "None known — investigated with no successor found";
  if (value === "partial") return "Partial — newer method preferred for named workloads";
  if (value === "general") return "General — newer method preferred across ordinary workloads";
  return value;
}

function renderSuitability(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  addBlock(cell, "Problem", api.document.spec.summary);
  addList(cell, api.document.assessment.applications);
  addBlock(cell, "Selection advice", api.document.assessment.selection_advice);
  return cell;
}

function renderDisqualifying(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  const avoid = el("p", undefined, "small");
  avoid.append(el("strong", "Avoid when"));
  cell.append(avoid);
  addList(cell, api.document.assessment.avoid);
  const drawbacks = el("p", undefined, "small");
  drawbacks.append(el("strong", "Drawbacks"));
  cell.append(drawbacks);
  addList(cell, api.document.assessment.drawbacks);
  const failures = el("p", undefined, "small");
  failures.append(el("strong", "Failure modes"));
  cell.append(failures);
  addList(cell, api.document.assessment.failure_modes);
  return cell;
}

function renderGuarantees(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  const contract = api.document.contract;
  addBlock(cell, "Outputs", contract.outputs);
  addList(cell, contract.postconditions);
  if (contract.accuracy) addBlock(cell, "Accuracy", contract.accuracy);
  if (contract.randomness) addBlock(cell, "Randomness", contract.randomness);
  if (contract.concurrency) addBlock(cell, "Concurrency", contract.concurrency);
  if (contract.persistence) addBlock(cell, "Persistence", contract.persistence);
  return cell;
}

function renderImplementation(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  addBlock(cell, "Difficulty", api.document.assessment.implementation);
  addBlock(cell, "Rationale", api.document.assessment.difficulty_reason);
  return cell;
}

function renderCosts(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  const costs = api.document.costs;
  if (costs.length === 0) {
    cell.append(el("p", "Unspecified", "small muted"));
    return cell;
  }
  for (const cost of costs) {
    const heading = el("p", undefined, "small");
    heading.append(el("strong", cost.operation));
    cell.append(heading);
    const list = el("ul", undefined, "small");
    list.append(el("li", `Worst: ${cost.worst}`));
    list.append(el("li", `Typical: ${cost.typical}`));
    list.append(el("li", `Amortized: ${cost.amortized ?? "Unspecified"}`));
    if (cost.expected) list.append(el("li", `Expected: ${cost.expected}`));
    if (cost.auxiliary) list.append(el("li", `Auxiliary space: ${cost.auxiliary}`));
    if (cost.io) list.append(el("li", `I/O: ${cost.io}`));
    cell.append(list);
  }
  return cell;
}

function renderBottlenecks(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  const scenarios = api.document.performance;
  if (scenarios.length === 0) {
    cell.append(el("p", "Unspecified", "small muted"));
    return cell;
  }
  const observations = api.document.observations ?? [];
  for (const scenario of scenarios) {
    const block = el("div", undefined, "scenario");
    const heading = el("p", undefined, "small");
    heading.append(el("strong", `${scenario.operation} / ${scenario.id} — `));
    heading.append(document.createTextNode(`${scenario.basis} basis`));
    block.append(heading);
    addBlock(block, "Workload", scenario.workload);
    addBlock(block, "Environment", scenario.environment);
    if (scenario.protocol) addBlock(block, "Protocol", scenario.protocol);
    if (scenario.runs !== undefined) addBlock(block, "Runs", String(scenario.runs));
    addBlock(block, "Expectation", scenario.expectation);
    addBlock(block, "Bottlenecks", scenario.bottlenecks.join(" "));
    addBlock(block, "Limitations", scenario.limitations);
    const shown =
      scenario.basis === "judgment"
        ? []
        : observations.filter((item) => item.scenario === scenario.id);
    if (shown.length > 0) {
      const list = el("ul", undefined, "small");
      for (const observation of shown) {
        const value =
          observation.statistic === "range"
            ? `${observation.low}–${observation.high}`
            : String(observation.value);
        list.append(
          el(
            "li",
            `${observation.metric} (${observation.unit}), ${observation.statistic}: ${value}; samples ${observation.samples ?? "unspecified"}; scope: ${observation.scope}`,
          ),
        );
      }
      block.append(list);
    }
    cell.append(block);
  }
  return cell;
}

function renderEvidence(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  addBlock(cell, "Embedded status", api.document.spec.status);
  addBlock(cell, "Effective status", api.release.effectiveStatus);
  if (api.site.notices.length > 0) {
    const list = el("ul", undefined, "small");
    for (const notice of api.site.notices)
      list.append(el("li", `${notice.severity.toUpperCase()}: ${notice.reason}`));
    cell.append(list);
  }
  const reviews = api.document.reviews ?? [];
  if (reviews.length === 0) {
    cell.append(
      el("p", "No editorial or reproduction reviews recorded for this release.", "small muted"),
    );
  } else {
    const list = el("ul", undefined, "small");
    for (const review of reviews) {
      list.append(
        el(
          "li",
          `${review.kind} by ${review.reviewer} (${review.date}): ${review.result}${review.independent ? ", independent" : ""}. ${review.report}`,
        ),
      );
    }
    cell.append(list);
  }
  return cell;
}

function renderMaintenance(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  addBlock(cell, "Maintenance", api.document.assessment.maintenance ?? "Unspecified");
  addBlock(cell, "Last updated", api.document.spec.updated);
  addBlock(cell, "License", api.document.spec.license);
  if (api.document.assessment.portability)
    addBlock(cell, "Portability", api.document.assessment.portability);
  return cell;
}

function renderAlternatives(api: ReleaseApi): HTMLElement {
  const cell = el("div");
  addBlock(cell, "Supersession", certaintyLabel(api.document.assessment.supersession));
  const relations = api.document.relations ?? [];
  if (relations.length === 0) {
    cell.append(el("p", "No related methods are listed.", "small muted"));
  } else {
    const list = el("ul", undefined, "small");
    for (const relation of relations) {
      list.append(
        el(
          "li",
          `${relation.kind}: ${relation.target}${relation.version ? `@${relation.version}` : ""}. ${relation.reason}${relation.conditions ? ` Conditions: ${relation.conditions}` : ""}`,
        ),
      );
    }
    cell.append(list);
  }
  return cell;
}

const CRITERIA: Array<{ label: string; render: (api: ReleaseApi) => HTMLElement }> = [
  { label: "Suitability", render: renderSuitability },
  { label: "Disqualifying conditions", render: renderDisqualifying },
  { label: "Guarantees", render: renderGuarantees },
  { label: "Implementation difficulty and rationale", render: renderImplementation },
  { label: "Worst and amortized costs", render: renderCosts },
  { label: "Practical bottlenecks", render: renderBottlenecks },
  { label: "Evidence", render: renderEvidence },
  { label: "Maintenance", render: renderMaintenance },
  { label: "Alternatives", render: renderAlternatives },
];

function showErrors(messages: string[]): void {
  if (!errors) return;
  errors.replaceChildren();
  if (messages.length === 0) return;
  const notice = el("div", undefined, "notice notice--warning");
  notice.setAttribute("role", "alert");
  notice.append(el("h3", "This comparison URL cannot be resolved"));
  const list = el("ul");
  for (const message of messages) list.append(el("li", message));
  notice.append(list);
  errors.append(notice);
}

function buildTable(items: SelectedRelease[]): HTMLElement {
  const wrap = el("div", undefined, "compare-table-wrap");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", "Release comparison table");
  const table = el("table", undefined, "compare-table");
  const caption = el(
    "caption",
    `Comparison of ${items.map((item) => item.key).join(", ")}`,
    "sr-only",
  );
  table.append(caption);
  const thead = el("thead");
  const headRow = el("tr");
  headRow.append(el("th", "Criterion"));
  for (const item of items) {
    const th = el("th");
    th.scope = "col";
    const title = el("a", item.api.document.spec.title);
    title.href = item.api.release.pagePath;
    th.append(title);
    const label = el("span", ` ${item.api.release.version}`, "release-label");
    th.append(label);
    const key = el("span", item.key, "release-label");
    th.append(key);
    const standing = item.api.site.recommended
      ? "Current recommendation"
      : item.api.site.preview
        ? "Draft preview — not recommended"
        : `Not selected (${item.api.release.effectiveStatus})`;
    th.append(el("span", standing, "release-label"));
    const currentKey = catalog.current[item.api.release.id];
    if (currentKey && currentKey !== item.key) {
      const current = el("span", undefined, "release-label");
      current.append(
        document.createTextNode("Current catalog option (not this frozen selection): "),
      );
      const separator = currentKey.lastIndexOf("@");
      const link = el("a", currentKey);
      link.href = `/specs/${encodeURIComponent(currentKey.slice(0, separator))}/${encodeURIComponent(currentKey.slice(separator + 1))}/`;
      current.append(link);
      th.append(current);
    }
    headRow.append(th);
  }
  thead.append(headRow);
  table.append(thead);

  const tbody = el("tbody");
  for (const criterion of CRITERIA) {
    const row = el("tr");
    const th = el("th", criterion.label);
    th.scope = "row";
    row.append(th);
    for (const item of items) {
      const td = el("td");
      td.dataset.release = `${item.api.document.spec.title} ${item.api.release.version}`;
      td.append(criterion.render(item.api));
      row.append(td);
    }
    tbody.append(row);
  }
  table.append(tbody);
  wrap.append(table);
  return wrap;
}

function parseSelection(): { validKeys: string[]; messages: string[] } {
  const params = new URLSearchParams(window.location.search);
  const raw = ["a", "b", "c"]
    .map((name) => params.get(name))
    .filter((value): value is string => value !== null && value.length > 0);
  const messages: string[] = [];
  const unique: string[] = [];
  for (const key of raw) {
    if (!validKeys.has(key)) {
      messages.push(`Unknown or malformed release key “${key}”. No nearby version is substituted.`);
      continue;
    }
    if (unique.includes(key)) {
      messages.push(`Duplicate release key “${key}” in the URL.`);
      continue;
    }
    unique.push(key);
  }
  if (unique.length === 0 && messages.length === 0)
    messages.push("Add two or three valid release keys as ?a=id@version&b=id@version.");
  if (unique.length === 1) messages.push("Select at least two exact releases to compare.");
  if (unique.length > catalog.max)
    messages.push(`A comparison can contain at most ${catalog.max} releases.`);
  return { validKeys: unique.slice(0, catalog.max), messages };
}

async function fetchRelease(key: string): Promise<SelectedRelease> {
  const separator = key.lastIndexOf("@");
  const id = key.slice(0, separator);
  const version = key.slice(separator + 1);
  const response = await fetch(
    `/data/v1/${encodeURIComponent(id)}/${encodeURIComponent(version)}.json`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!response.ok)
    throw new Error(`local release record for ${key} returned HTTP ${response.status}`);
  const api = (await response.json()) as ReleaseApi;
  if (api.release?.id !== id || api.release.version !== version)
    throw new Error(`local release record for ${key} did not match the requested identity`);
  return { key, api };
}

async function renderComparison(): Promise<void> {
  const selection = parseSelection();
  if (retry) retry.hidden = true;
  showErrors(selection.messages);
  if (output) output.replaceChildren();
  if (empty) empty.hidden = selection.validKeys.length > 0;
  if (status) {
    status.textContent =
      selection.validKeys.length > 0
        ? `Loading ${selection.validKeys.length} validated local release record${selection.validKeys.length === 1 ? "" : "s"}…`
        : "No complete two-release selection is available.";
  }
  if (selection.validKeys.length < 2) return;

  try {
    const items = await Promise.all(selection.validKeys.map((key) => fetchRelease(key)));
    if (!output) return;
    output.replaceChildren(buildTable(items));
    if (status)
      status.textContent = `Comparing ${items.length} exact releases: ${items.map((item) => item.key).join(", ")}.`;
    if (empty) empty.hidden = true;
  } catch (error) {
    if (status) status.textContent = "The selected local release record could not be loaded.";
    showErrors([error instanceof Error ? error.message : "Unknown local fetch failure."]);
    if (retry) retry.hidden = false;
  }
}

retry?.addEventListener("click", () => {
  void renderComparison();
});
window.addEventListener("popstate", () => {
  void renderComparison();
});

void renderComparison();
