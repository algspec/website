// Persists exact release keys chosen for comparison and updates the compare bar without consulting current recommendations.
// Not responsible for rendering the comparison page or resolving query parameters into fetches.
// Loaded on the browse page beside the progressive search script.
const STORAGE_KEY = "algspec:compare-selection";
const MAX_RELEASES = 4;

let selected: string[] = readSelection();
const labels = new Map<string, string>();

function readSelection(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(
        parsed.filter(
          (item): item is string =>
            typeof item === "string" && /^[a-z][a-z0-9-]*@\d+\.\d+\.\d+$/.test(item),
        ),
      ),
    ].slice(0, MAX_RELEASES);
  } catch {
    return [];
  }
}

function persist(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(selected));
  } catch {
    // The current page can still compare; only persistence across visits is lost.
  }
}

function compareHref(): string {
  const params = new URLSearchParams();
  const names = ["a", "b", "c", "d"];
  selected.forEach((key, index) => params.set(names[index] ?? `x${index}`, key));
  return `/compare/?${params.toString()}`;
}

function updateBar(): void {
  const bar = document.querySelector<HTMLElement>("#compare-bar");
  const count = document.querySelector<HTMLElement>("#compare-count");
  const link = document.querySelector<HTMLAnchorElement>("#compare-link");
  const feedback = document.querySelector<HTMLElement>("#compare-feedback");
  if (bar) bar.hidden = selected.length === 0;
  if (count) count.textContent = String(selected.length);
  if (link) {
    link.href = compareHref();
    link.textContent =
      selected.length < 2
        ? "Compare selected releases (choose at least two)"
        : `Compare ${selected.length} selected releases`;
    link.setAttribute("aria-disabled", selected.length < 2 ? "true" : "false");
  }
  if (selected.length === MAX_RELEASES && feedback && feedback.textContent === "") {
    feedback.textContent =
      "Four releases is the maximum for one comparison. Remove one to add another.";
  }
}

function syncCheckboxes(): void {
  for (const checkbox of document.querySelectorAll<HTMLInputElement>("input[data-compare-key]")) {
    const key = checkbox.dataset.compareKey ?? "";
    checkbox.checked = selected.includes(key);
    if (!selected.includes(key) && selected.length >= MAX_RELEASES) checkbox.disabled = true;
    else checkbox.disabled = false;
  }
  updateBar();
}

function syncAll(): void {
  syncCheckboxes();
}

document.addEventListener("change", (event) => {
  const target = event.target;
  if (
    !(target instanceof HTMLInputElement) ||
    target.type !== "checkbox" ||
    !target.dataset.compareKey
  )
    return;
  const key = target.dataset.compareKey;
  const label = target.dataset.compareLabel ?? key;
  const feedback = document.querySelector<HTMLElement>("#compare-feedback");
  if (target.checked) {
    if (selected.length >= MAX_RELEASES) {
      target.checked = false;
      if (feedback)
        feedback.textContent = `A comparison can hold at most ${MAX_RELEASES} distinct releases. Remove one before adding ${label}.`;
      return;
    }
    if (!selected.includes(key)) {
      selected = [...selected, key];
      labels.set(key, label);
    }
    if (feedback) feedback.textContent = "";
  } else {
    selected = selected.filter((item) => item !== key);
    if (feedback) feedback.textContent = "";
  }
  persist();
  syncCheckboxes();
});

document.querySelector("#compare-clear")?.addEventListener("click", () => {
  selected = [];
  persist();
  const feedback = document.querySelector<HTMLElement>("#compare-feedback");
  if (feedback) feedback.textContent = "Comparison selection cleared.";
  syncCheckboxes();
});

window.addEventListener("algspec:sync-compare", syncAll);
window.addEventListener("storage", () => {
  selected = readSelection();
  syncCheckboxes();
});

syncCheckboxes();
