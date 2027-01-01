// Applies task-specific capability filters from URL parameters without hiding the baseline HTML when scripts fail.
// Not responsible for catalog validation, definition text or comparison persistence.
// Loaded only on pages/tasks/[task]/index.astro.
import {
  capabilityFilterParams,
  capabilityMatches,
  parseCapabilityFilters,
  type CapabilityFilterParse,
} from "../lib/compare-data.ts";
import type { CapabilityState } from "../lib/types.ts";

interface TaskFilterContext {
  snapshot: string;
  keys: string[];
  labels: Record<string, string>;
}
const contextNode = document.querySelector<HTMLScriptElement>("#task-filter-context");
const context: TaskFilterContext = contextNode?.textContent
  ? (JSON.parse(contextNode.textContent) as TaskFilterContext)
  : { snapshot: "", keys: [], labels: {} };
const allowedKeys = context.keys;
const labels = context.labels;
const pageSnapshot =
  document.querySelector<HTMLMetaElement>('meta[name="algspec-snapshot"]')?.content ?? "";
const form = document.querySelector<HTMLFormElement>("#task-filter-form");
const warnings = document.querySelector<HTMLElement>("#task-filter-warnings");
const activeContainer = document.querySelector<HTMLElement>("#task-active-filters");
const countNode = document.querySelector<HTMLElement>("#task-result-count");
const zeroNode = document.querySelector<HTMLElement>("#task-zero-results");
const relaxContainer = document.querySelector<HTMLElement>("#task-relax-actions");
const note = document.querySelector<HTMLElement>("#task-filter-note");
const candidates = Array.from(document.querySelectorAll<HTMLElement>("[data-task-candidate]"));
const candidateStates = new Map<HTMLElement, Record<string, CapabilityState>>();
for (const item of candidates) {
  try {
    candidateStates.set(
      item,
      JSON.parse(item.dataset.capabilities ?? "{}") as Record<string, CapabilityState>,
    );
  } catch {
    candidateStates.set(item, {});
  }
}

function readParsed(): CapabilityFilterParse {
  return parseCapabilityFilters(new URLSearchParams(window.location.search), allowedKeys);
}

function syncSelects(parsed: CapabilityFilterParse): void {
  if (!form) return;
  for (const select of form.querySelectorAll<HTMLSelectElement>("select[data-cap-filter]")) {
    const key = select.dataset.capFilter ?? "";
    const values = parsed.filters[key] ?? [];
    const combined = values.join(",");
    if (values.length === 0) select.value = "";
    else if (select.querySelector(`option[value="${combined}"]`)) select.value = combined;
    else if (values.length === 1) select.value = values[0] ?? "";
    else select.value = "";
  }
}

function writeFilters(parsed: CapabilityFilterParse): void {
  const params = capabilityFilterParams(parsed.filters);
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history.replaceState(null, "", url);
}

function renderWarnings(parsed: CapabilityFilterParse): void {
  if (!warnings) return;
  const messages: string[] = [];
  for (const key of parsed.stale)
    messages.push(
      `Ignored stale capability filter cap.${key}: this key is not registered for this task.`,
    );
  for (const item of parsed.malformed)
    messages.push(
      `Ignored malformed capability filter value “${item.value}” for cap.${item.key}; use true, false or unknown.`,
    );
  if (pageSnapshot && context.snapshot && pageSnapshot !== context.snapshot)
    messages.push(
      "This page and its capability data come from different snapshots. Reload before relying on filtered results; the static unfiltered list remains available.",
    );
  warnings.replaceChildren();
  warnings.hidden = messages.length === 0;
  if (messages.length > 0) {
    const list = document.createElement("ul");
    for (const message of messages) {
      const li = document.createElement("li");
      li.textContent = message;
      list.append(li);
    }
    warnings.append(list);
  }
}

function matchesFilters(
  record: Record<string, CapabilityState>,
  filters: CapabilityFilterParse["filters"],
): boolean {
  return Object.entries(filters).every(([key, values]) => {
    if (values.length === 0) return true;
    const state = record[key] ?? "unknown";
    return values.some((value) => capabilityMatches(state, value));
  });
}

function apply(): void {
  const parsed = readParsed();
  syncSelects(parsed);
  renderWarnings(parsed);
  let visible = 0;
  for (const item of candidates) {
    const show = matchesFilters(candidateStates.get(item) ?? {}, parsed.filters);
    item.hidden = !show;
    if (show) visible += 1;
    const group = item.closest<HTMLElement>("[data-task-group]");
    if (group) {
      const any = Array.from(group.querySelectorAll<HTMLElement>("[data-task-candidate]")).some(
        (entry) => !entry.hidden,
      );
      group.hidden = !any;
    }
  }
  if (countNode) {
    countNode.replaceChildren();
    const strong = document.createElement("strong");
    strong.textContent = String(visible);
    countNode.append(
      strong,
      document.createTextNode(` matching method${visible === 1 ? "" : "s"}`),
    );
  }
  if (zeroNode) zeroNode.hidden = visible > 0 || candidates.length === 0;

  if (activeContainer) {
    activeContainer.replaceChildren();
    for (const key of Object.keys(parsed.filters).sort()) {
      for (const value of parsed.filters[key] ?? []) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "tag";
        chip.textContent = `${labels[key] ?? key} (${key}): ${value === "true" ? "Yes" : value === "false" ? "No" : "Unknown"} ×`;
        chip.setAttribute("aria-label", `Remove filter ${labels[key] ?? key} ${value}`);
        chip.addEventListener("click", () => {
          const current = readParsed();
          current.filters[key] = (current.filters[key] ?? []).filter((item) => item !== value);
          if ((current.filters[key] ?? []).length === 0) delete current.filters[key];
          writeFilters(current);
          apply();
        });
        activeContainer.append(chip);
      }
    }
  }
  if (relaxContainer) {
    relaxContainer.replaceChildren();
    if (visible === 0) {
      for (const key of Object.keys(parsed.filters).sort()) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button-secondary";
        button.textContent = `Remove filter ${labels[key] ?? key}`;
        button.addEventListener("click", () => {
          const current = readParsed();
          delete current.filters[key];
          writeFilters(current);
          apply();
        });
        relaxContainer.append(button);
      }
    }
  }
  if (note) {
    const active = Object.keys(parsed.filters).length;
    note.textContent = active ? ` (${active} active, ${visible} matching)` : "";
  }
}

const disclosure = document.querySelector<HTMLDetailsElement>("#task-filter-disclosure");
if (disclosure) {
  disclosure.hidden = false;
  document.querySelector("#task-filter-fallback")?.remove();
}
document.querySelector("#task-filter-done")?.addEventListener("click", () => {
  if (disclosure) disclosure.open = false;
  const results = document.querySelector<HTMLElement>("#task-candidates");
  results?.focus({ preventScroll: true });
  results?.scrollIntoView();
});

form?.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement) || !target.dataset.capFilter) return;
  const current = readParsed();
  const key = target.dataset.capFilter;
  if (target.value === "") delete current.filters[key];
  else current.filters[key] = [target.value as "true" | "false" | "unknown"];
  writeFilters(current);
  apply();
});
document.querySelector("#task-filter-reset")?.addEventListener("click", () => {
  const parsed = readParsed();
  parsed.filters = {};
  writeFilters(parsed);
  apply();
});
window.addEventListener("popstate", apply);
apply();
