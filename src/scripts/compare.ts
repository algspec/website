// Validates exact release selections, fetches matching local release records and renders the capability-aware comparison table.
// Not responsible for current comparison paths (rendered by the sealed Worker) or for inferring speedups across measurements.
import type { SpecDocument } from "../lib/types.ts";
import type { ComparisonContext, ComparisonColumn, ReleaseApiLike } from "../lib/compare-data.ts";
import {
  buildExactColumn,
  comparisonTaskGroups,
  relationKindLabel,
  stateLabel,
} from "../lib/compare-data.ts";

interface CatalogData extends ComparisonContext {
  keys: string[];
  max: number;
  current: Record<string, string>;
}

const catalogNode = document.querySelector<HTMLScriptElement>("#compare-catalog-data");
const output = document.querySelector<HTMLElement>("#compare-output");
const errors = document.querySelector<HTMLElement>("#compare-errors");
const status = document.querySelector<HTMLElement>("#compare-status");
const empty = document.querySelector<HTMLElement>("#compare-empty");
const retry = document.querySelector<HTMLButtonElement>("#compare-retry");
const actions = document.querySelector<HTMLElement>("#compare-actions");

const pageSnapshot =
  document.querySelector<HTMLMetaElement>('meta[name="algspec-snapshot"]')?.content ?? "";
const rawCatalog = catalogNode?.textContent
  ? (JSON.parse(catalogNode.textContent) as CatalogData)
  : null;
const catalog: CatalogData = rawCatalog ?? {
  snapshot: pageSnapshot,
  taskSynonyms: {},
  catalog: [],
  taxonomy: { terms: [], capabilities: [] },
  taskLabels: {},
  taskPages: {},
  keys: [],
  max: 4,
  current: {},
};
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

function addList(
  parent: HTMLElement,
  values: string[] | undefined,
  emptyText = "Unspecified",
): void {
  if (!values || values.length === 0) {
    parent.append(el("p", emptyText, "small muted"));
    return;
  }
  const list = el("ul", undefined, "small");
  for (const value of values) list.append(el("li", value));
  parent.append(list);
}

function addBlock(
  parent: HTMLElement,
  heading: string,
  text: string | undefined,
  fallback = "Unspecified",
): void {
  if (!text) {
    parent.append(el("p", `${heading}: ${fallback}.`, "small muted"));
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

function renderSuitability(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) {
    return unavailableCell(column);
  }
  const doc = column.release.document;
  addBlock(cell, "Problem", doc.spec.summary);
  addList(cell, doc.assessment.applications);
  addBlock(cell, "Selection advice", doc.assessment.selection_advice);
  addBlock(cell, "Preconditions", doc.contract.preconditions.join(" "));
  return cell;
}

function renderDisqualifying(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) return unavailableCell(column);
  const assessment = column.release.document.assessment;
  const label = (heading: string): HTMLElement => {
    const p = el("p", undefined, "small");
    p.append(el("strong", heading));
    return p;
  };
  cell.append(label("Avoid when"));
  addList(cell, assessment.avoid);
  cell.append(label("Drawbacks"));
  addList(cell, assessment.drawbacks);
  cell.append(label("Failure modes"));
  addList(cell, assessment.failure_modes);
  return cell;
}

function renderGuarantees(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) return unavailableCell(column);
  const contract: SpecDocument["contract"] = column.release.document.contract;
  addBlock(cell, "Outputs", contract.outputs);
  addList(cell, contract.postconditions);
  if (contract.accuracy) addBlock(cell, "Accuracy", contract.accuracy);
  if (contract.randomness) addBlock(cell, "Randomness", contract.randomness);
  if (contract.concurrency) addBlock(cell, "Concurrency", contract.concurrency);
  if (contract.persistence) addBlock(cell, "Persistence", contract.persistence);
  return cell;
}

function renderImplementation(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) return unavailableCell(column);
  const assessment = column.release.document.assessment;
  addBlock(cell, "Difficulty", assessment.implementation);
  addBlock(cell, "Rationale", assessment.difficulty_reason);
  return cell;
}

function renderCosts(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) return unavailableCell(column);
  const costs = column.release.document.costs;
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
    if (cost.best) list.append(el("li", `Best: ${cost.best}`));
    if (cost.expected) list.append(el("li", `Expected: ${cost.expected}`));
    if (cost.auxiliary) list.append(el("li", `Auxiliary space: ${cost.auxiliary}`));
    if (cost.io) list.append(el("li", `I/O: ${cost.io}`));
    cell.append(list);
  }
  return cell;
}

function renderBottlenecks(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) return unavailableCell(column);
  const doc = column.release.document;
  const scenarios = doc.performance;
  if (scenarios.length === 0) {
    cell.append(el("p", "Unspecified", "small muted"));
    return cell;
  }
  const observations = doc.observations ?? [];
  for (const scenario of scenarios) {
    const block = el("div", undefined, "scenario");
    const heading = el("p", undefined, "small");
    heading.append(el("strong", `${scenario.operation} / ${scenario.id} — `));
    heading.append(document.createTextNode(`${scenario.basis} basis`));
    block.append(heading);
    addBlock(block, "Workload", scenario.workload);
    addBlock(block, "Environment and hardware assumptions", scenario.environment);
    if (scenario.protocol) addBlock(block, "Protocol", scenario.protocol);
    if (scenario.runs !== undefined) addBlock(block, "Runs", String(scenario.runs));
    if (scenario.date) addBlock(block, "Date", scenario.date);
    if (scenario.implementation) addBlock(block, "Implementation", scenario.implementation);
    addBlock(block, "Expectation", scenario.expectation);
    addBlock(block, "Bottlenecks", scenario.bottlenecks.join(" "));
    addBlock(block, "Sensitivity", scenario.sensitivity);
    addBlock(block, "Comparison", scenario.comparison);
    addBlock(block, "Evidence", scenario.evidence);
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

function renderEvidence(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) return unavailableCell(column);
  addBlock(cell, "Status", releaseStatusLabel(column.release));
  if (column.release.format === "1.3" || column.release.format === "1.4") {
    const spec = column.release.document.spec;
    addBlock(cell, "Independent AI review", spec.independent_ai_review || "Not recorded");
    addBlock(cell, "Human review", spec.human_review || "Not recorded");
  }
  if (column.release.notices.length > 0) {
    const list = el("ul", undefined, "small");
    for (const notice of column.release.notices)
      list.append(el("li", `${notice.severity.toUpperCase()}: ${notice.reason}`));
    cell.append(list);
  }
  const reviews = column.release.document.reviews ?? [];
  if (reviews.length === 0) {
    cell.append(el("p", "No optional review reports recorded for this release.", "small muted"));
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

function renderMaintenance(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) return unavailableCell(column);
  const doc = column.release.document;
  addBlock(cell, "Maintenance", doc.assessment.maintenance ?? "Unspecified");
  addBlock(cell, "Maturity", doc.classification.maturity ?? "Unspecified");
  addBlock(cell, "Last updated", doc.spec.updated);
  addBlock(cell, "License", doc.spec.license);
  if (doc.assessment.portability) addBlock(cell, "Portability", doc.assessment.portability);
  return cell;
}

function renderAlternatives(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  if (!column.release) return unavailableCell(column);
  const doc = column.release.document;
  addBlock(cell, "Supersession", certaintyLabel(doc.assessment.supersession));
  const relations = doc.relations ?? [];
  if (relations.length === 0) {
    cell.append(el("p", "No related methods are listed in this release.", "small muted"));
  } else {
    const list = el("ul", undefined, "small");
    for (const relation of relations) {
      list.append(
        el(
          "li",
          `${relationKindLabel(relation.kind)}: ${relation.target}${relation.entry ? ` (${relation.entry})` : ""}${relation.version ? `@${relation.version}` : ""}. ${relation.reason}${relation.conditions ? ` Conditions: ${relation.conditions}` : ""}`,
        ),
      );
    }
    cell.append(list);
  }
  return cell;
}

function unavailableCell(column: ComparisonColumn): HTMLElement {
  const cell = el("div");
  cell.append(el("p", column.unavailableReason ?? "No current recommendation.", "small muted"));
  return cell;
}

function releaseStatusLabel(release: ComparisonColumn["release"]): string {
  if (!release) return "Unavailable";
  if (release.format !== "1.3" && release.format !== "1.4") {
    return release.effectiveStatus !== release.status
      ? `${release.effectiveStatus} (stored status: ${release.status})`
      : release.effectiveStatus;
  }
  const base =
    release.effectiveStatus === "published"
      ? "Published · AI tested"
      : release.effectiveStatus === "draft"
        ? "Draft · Ready to use"
        : release.effectiveStatus;
  return release.effectiveStatus !== release.status
    ? `${base} (stored status: ${release.status})`
    : base;
}

function renderColumnHead(column: ComparisonColumn): HTMLElement {
  const th = el("th");
  th.scope = "col";
  if (column.release) {
    const release = column.release;
    const title = el("a", column.title);
    title.href = release.releasePagePath;
    th.append(title);
    for (const line of [
      `Version ${release.version} · ${releaseStatusLabel(release)}`,
      `Status: ${releaseStatusLabel(release)} · Updated ${release.updated}`,
      `Format ${release.format} · License ${release.license}`,
    ]) {
      th.append(el("span", line, "release-label"));
    }
    const links = el("span", undefined, "release-label");
    const releaseLink = el("a", "Exact release page");
    releaseLink.href = release.releasePagePath;
    const downloadLink = el("a", `Download ${release.id}-${release.version}.toml`);
    downloadLink.href = release.tomlPath;
    links.append(releaseLink, document.createTextNode(" · "), downloadLink);
    th.append(links);
    for (const notice of release.notices) {
      th.append(el("span", `${notice.severity.toUpperCase()}: ${notice.reason}`, "release-label"));
    }
    const currentKey = catalog.current[release.id];
    if (currentKey && currentKey !== `${release.id}@${release.version}`) {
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
  } else {
    th.append(document.createTextNode(column.title));
    th.append(el("span", "No current recommendation", "release-label"));
    th.append(el("span", column.unavailableReason ?? "Unavailable", "release-label"));
    const history = el("a", "History and current status", "release-label");
    history.href = column.page;
    th.append(history);
  }
  return th;
}

function buildTable(columns: ComparisonColumn[]): HTMLElement {
  const wrap = el("div", undefined, "compare-table-wrap");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", "Release comparison table");
  const table = el("table", undefined, "compare-table");
  table.dataset.columns = String(columns.length);
  const caption = el(
    "caption",
    `Comparison of ${columns.map((item) => `${item.id}@${item.release?.version ?? "unavailable"}`).join(", ")}`,
    "sr-only",
  );
  table.append(caption);
  const thead = el("thead");
  const headRow = el("tr");
  headRow.append(el("th", "Criterion"));
  for (const column of columns) headRow.append(renderColumnHead(column));
  thead.append(headRow);
  table.append(thead);

  const criteria: Array<{ label: string; render: (column: ComparisonColumn) => HTMLElement }> = [
    { label: "Suitability", render: renderSuitability },
    { label: "Disqualifying conditions", render: renderDisqualifying },
    { label: "Guarantees", render: renderGuarantees },
    { label: "Implementation difficulty and rationale", render: renderImplementation },
    { label: "Worst and amortized costs", render: renderCosts },
    { label: "Practical bottlenecks and hardware assumptions", render: renderBottlenecks },
    { label: "Evidence and notices", render: renderEvidence },
    { label: "Maintenance, maturity and license", render: renderMaintenance },
    { label: "Alternatives", render: renderAlternatives },
  ];
  const tbody = el("tbody");
  const taskGroups = comparisonTaskGroups(
    columns,
    catalog.taxonomy,
    catalog.taskLabels,
    catalog.taskPages,
  );
  for (const criterion of criteria) {
    const row = el("tr");
    const th = el("th", criterion.label);
    th.scope = "row";
    row.append(th);
    for (const column of columns) {
      const td = el("td");
      td.dataset.release = `${column.title} ${column.release?.version ?? "unavailable"}`;
      td.append(criterion.render(column));
      row.append(td);
    }
    tbody.append(row);
    if (criterion.label === "Guarantees") {
      for (const group of taskGroups) {
        const taskRow = el("tr");
        const taskHead = el("th");
        taskHead.scope = "row";
        const link = el("a", group.label);
        link.href = group.page;
        taskHead.append(document.createTextNode("Capabilities — "), link);
        taskRow.append(taskHead);
        for (const column of columns) {
          const td = el("td");
          td.dataset.release = `${column.title} ${column.release?.version ?? "unavailable"}`;
          if (!column.release) {
            td.append(el("p", "Unavailable", "small muted"));
          } else if (group.capabilities.length === 0) {
            td.append(el("p", "No registered capability for this task.", "small muted"));
          } else {
            for (const capability of group.capabilities) {
              const p = el("p", undefined, "small");
              const defLink = el("a", undefined);
              defLink.href = capability.anchor;
              defLink.append(el("code", capability.key));
              const state = capability.states[column.id] ?? "inapplicable";
              p.append(
                defLink,
                document.createTextNode(": "),
                el("strong", state === "unavailable" ? "Unavailable" : stateLabel(state)),
              );
              p.title = capability.definition;
              td.append(p);
            }
          }
          taskRow.append(td);
        }
        tbody.append(taskRow);
      }
    }
  }
  table.append(tbody);
  wrap.append(table);
  return wrap;
}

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

function parseSelection(): { validKeys: string[]; messages: string[]; fatal: boolean } {
  const params = new URLSearchParams(window.location.search);
  const messages: string[] = [];
  const names = ["a", "b", "c", "d"];
  let anySelectionParam = false;
  for (const [name, value] of params.entries()) {
    if (name.startsWith("a") || names.includes(name)) anySelectionParam = true;
    if (names.includes(name) && value.length > 0) anySelectionParam = true;
  }
  if (!anySelectionParam) {
    return { validKeys: [], messages: [], fatal: false };
  }
  for (const name of new Set(params.keys())) {
    if (!names.includes(name) && params.get(name) !== "") {
      messages.push(
        `Unsupported comparison parameter “${name}”. Use contiguous a through d parameters in display order.`,
      );
    }
  }
  for (const name of names) {
    const values = params.getAll(name);
    if (values.length > 1) messages.push(`Parameter ${name} appears more than once.`);
  }
  let contiguous = true;
  const raw: string[] = [];
  for (let index = 0; index < names.length; index += 1) {
    const name = names[index] ?? "";
    const value = params.get(name);
    if (value === null || value.length === 0) {
      if (index === 0 && params.has("b")) {
        messages.push("Exact comparison parameters must start at a and be contiguous.");
      }
      for (let later = index + 1; later < names.length; later += 1) {
        if (params.get(names[later] ?? "")) {
          messages.push(
            "Exact comparison parameters must be contiguous starting at a without gaps.",
          );
          contiguous = false;
        }
      }
      break;
    }
    if (index > 0 && params.getAll(names[index - 1] ?? "").length === 0) {
      contiguous = false;
    }
    raw.push(value);
  }
  void contiguous;
  const unique: string[] = [];
  for (const key of raw) {
    if (!validKeys.has(key)) {
      messages.push(
        `Unknown or malformed release key “${key}”. No nearby version is substituted; open the current page or release history to choose a valid version.`,
      );
      continue;
    }
    if (unique.includes(key)) {
      messages.push(`Duplicate release key “${key}” in the URL.`);
      continue;
    }
    unique.push(key);
  }
  if (unique.length === 1 && messages.length === 0)
    messages.push("Select at least two exact releases to compare.");
  if (raw.length > catalog.max)
    messages.push(`A comparison can contain at most ${catalog.max} releases.`);
  return { validKeys: unique.slice(0, catalog.max), messages, fatal: true };
}

async function fetchRelease(key: string): Promise<{ api: ReleaseApiLike }> {
  const separator = key.lastIndexOf("@");
  const id = key.slice(0, separator);
  const version = key.slice(separator + 1);
  const load = async (noStore: boolean): Promise<ReleaseApiLike> => {
    const response = await fetch(
      `/data/v1/${encodeURIComponent(id)}/${encodeURIComponent(version)}.json`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
        ...(noStore ? { cache: "no-store" as const } : {}),
      },
    );
    if (!response.ok) {
      throw new Error(`local release record for ${key} returned HTTP ${response.status}`);
    }
    const api = (await response.json()) as ReleaseApiLike;
    if (api.release?.id !== id || api.release.version !== version) {
      throw new Error(`local release record for ${key} did not match the requested identity`);
    }
    if (api.snapshot !== catalog.snapshot || (pageSnapshot && api.snapshot !== pageSnapshot)) {
      throw new Error("snapshot-mismatch");
    }
    return api;
  };
  try {
    return { api: await load(false) };
  } catch (error) {
    if (error instanceof Error && error.message === "snapshot-mismatch") {
      return { api: await load(true) };
    }
    throw error;
  }
}

async function copyText(
  text: string,
  fallback: HTMLInputElement | null,
  feedback: HTMLElement | null,
): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    if (feedback) feedback.textContent = "Copied the exact comparison link.";
  } catch {
    fallback?.focus();
    fallback?.select();
    if (feedback)
      feedback.textContent =
        "Clipboard access failed. The exact comparison link is selected for manual copying.";
  }
}

function renderActions(columns: ComparisonColumn[]): void {
  if (!actions) return;
  actions.replaceChildren();
  const ids = [...new Set(columns.map((column) => column.id))].sort();
  const currentLink = el("a", "Compare current recommendations", "button-secondary");
  currentLink.href = `/compare/${ids.join("/")}/`;
  const exactUrl = `https://algspec.org/compare/?${columns
    .map(
      (column, index) =>
        `${"abcd"[index]}=${encodeURIComponent(`${column.id}@${column.release?.version ?? ""}`)}`,
    )
    .join("&")}`;
  const exactButton = el("button", "Copy exact comparison", "button-primary");
  exactButton.type = "button";
  const exactInput = el("input");
  exactInput.type = "text";
  exactInput.readOnly = true;
  exactInput.value = exactUrl;
  exactInput.setAttribute("aria-label", "Exact comparison URL");
  exactInput.className = "break-anywhere";
  const feedback = el("p", undefined, "copy-feedback");
  feedback.setAttribute("aria-live", "polite");
  exactButton.addEventListener("click", () => void copyText(exactUrl, exactInput, feedback));
  if (ids.length >= 2 && ids.every((id) => catalog.current[id])) actions.append(currentLink);
  actions.append(exactButton);
  const inputRow = el("div", undefined, "field");
  inputRow.append(el("span", "Exact comparison URL:", "label"), exactInput);
  actions.append(inputRow, feedback);
  const note = el(
    "p",
    "The exact link keeps these versions and shows any later notices or withdrawals.",
    "small muted",
  );
  actions.append(note);
}

async function renderComparison(): Promise<void> {
  const selection = parseSelection();
  if (retry) retry.hidden = true;
  showErrors(selection.messages);
  if (output) output.replaceChildren();
  if (actions) actions.replaceChildren();
  if (empty) empty.hidden = selection.validKeys.length > 0 || selection.fatal;
  if (status) {
    status.textContent =
      selection.validKeys.length > 0
        ? `Loading ${selection.validKeys.length} validated local release record${selection.validKeys.length === 1 ? "" : "s"}…`
        : selection.messages.length > 0
          ? "The comparison URL is invalid."
          : "No release keys selected yet.";
  }
  if (selection.validKeys.length < 2 || selection.messages.length > 0) return;

  try {
    const loaded = await Promise.all(selection.validKeys.map((key) => fetchRelease(key)));
    const columns = loaded.map((item) => buildExactColumn(catalog, item.api));
    if (!output) return;
    output.replaceChildren(buildTable(columns));
    const note = el(
      "p",
      "Performance figures are grouped by operation and scenario with basis, workload, hardware assumptions, units, statistic, samples and protocol. No ranking or speedup ratio is inferred across unrelated measurements.",
      "small muted",
    );
    output.append(note);
    renderActions(columns);
    if (status) {
      status.textContent = `Comparing ${columns.length} exact releases: ${columns
        .map((column) => `${column.id}@${column.release?.version}`)
        .join(", ")}.`;
    }
    if (empty) empty.hidden = true;
  } catch (error) {
    if (status) status.textContent = "The selected local release record could not be loaded.";
    if (error instanceof Error && error.message === "snapshot-mismatch") {
      showErrors([
        "The local release records come from a different catalog snapshot even after a revalidation retry. No mixed-snapshot comparison was rendered. Reload the page to retry.",
      ]);
    } else {
      showErrors([error instanceof Error ? error.message : "Unknown local fetch failure."]);
    }
    if (retry) retry.hidden = false;
  }
}

retry?.addEventListener("click", () => {
  void renderComparison();
});
window.addEventListener("popstate", () => {
  void renderComparison();
});
window.addEventListener("algspec:sync-compare", () => {
  // Selection checkboxes are not part of the exact comparison view.
});

void renderComparison();
