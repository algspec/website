// Applies and toggles the light/dark theme without making storage availability a prerequisite for switching.
// Not responsible for the pre-paint initialization inline in BaseLayout.
// Loaded once per page by BaseLayout.
const THEME_KEY = "theme";
const root = document.documentElement;
let current: "light" | "dark" = root.getAttribute("data-theme") === "dark" ? "dark" : "light";

function readStored(): "light" | "dark" | null {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function writeStored(value: "light" | "dark"): void {
  try {
    window.localStorage.setItem(THEME_KEY, value);
  } catch {
    // The switch still applies for the current page when storage is unavailable.
  }
}

function reflect(): void {
  root.setAttribute("data-theme", current);
  root.classList.toggle("dark", current === "dark");
  const button = document.querySelector<HTMLButtonElement>("#theme-btn");
  if (button) {
    const next = current === "dark" ? "light" : "dark";
    button.setAttribute("aria-label", `Switch to ${next} theme`);
    button.setAttribute("title", `Switch to ${next} theme`);
    button.setAttribute("aria-pressed", current === "dark" ? "true" : "false");
  }
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.body).backgroundColor;
}

function applyInitial(): void {
  current =
    readStored() ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  reflect();
}

function toggle(): void {
  current = current === "dark" ? "light" : "dark";
  writeStored(current);
  reflect();
}

applyInitial();
document.querySelector<HTMLButtonElement>("#theme-btn")?.addEventListener("click", toggle);
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (event) => {
  if (readStored() === null) {
    current = event.matches ? "dark" : "light";
    reflect();
  }
});
