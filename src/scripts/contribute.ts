// Powers the local contribution report builder, GitHub/email handoff and the self-identifying TOML authoring workspace.
// Not responsible for submitting anything automatically, validating cross-field semantics or publishing files.
// Loaded only by pages/contribute/index.astro.
interface ReleaseContext {
  id: string;
  version: string;
  format: string;
  title: string;
  status: string;
  effectiveStatus: string;
  releasePage: string;
  tomlUrl: string;
  digest: string;
}

const contextNode = document.querySelector<HTMLScriptElement>("#contribution-context");
const emailNode = document.querySelector<HTMLScriptElement>("#contribution-email");
const contexts: Record<string, ReleaseContext> = contextNode?.textContent
  ? (JSON.parse(contextNode.textContent) as Record<string, ReleaseContext>)
  : {};
const correctionEmail = emailNode?.textContent
  ? (JSON.parse(emailNode.textContent) as { email: string }).email
  : "";

function byId<T extends HTMLElement>(id: string): T | null {
  return document.querySelector<T>(`#${id}`);
}

const INTENTS: Record<string, { label: string; template: string }> = {
  correction: { label: "Correct wording or a claim", template: "correction.yml" },
  counterexample: { label: "Report a counterexample", template: "counterexample.yml" },
  reuse: { label: "Report reuse", template: "evidence.yml" },
  evidence: { label: "Supply measurements or evidence", template: "evidence.yml" },
  reproduce: { label: "Report a reproduction", template: "evidence.yml" },
  proposal: { label: "Propose an algorithm", template: "proposal.yml" },
  "full-entry": { label: "Submit a full entry", template: "proposal.yml" },
  suggestion: { label: "Suggest a connection", template: "connection.yml" },
};

const DRAFT_KEY = "algspec:contribution-draft";
const reportIds = [
  "intent",
  "section",
  "id",
  "version",
  "case",
  "language",
  "format",
  "page",
  "toml",
  "digest",
  "expected",
  "observed",
  "steps",
  "link",
  "name",
  "credit",
  "safe",
] as const;

function field(
  id: (typeof reportIds)[number],
): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null {
  return byId(`report-${id}`);
}

function valueOf(id: (typeof reportIds)[number]): string {
  const node = field(id);
  if (!node) return "";
  if (node instanceof HTMLInputElement && node.type === "checkbox")
    return node.checked ? "yes" : "no";
  return node.value.trim();
}

function setValue(id: (typeof reportIds)[number], value: string): void {
  const node = field(id);
  if (!node) return;
  if (node instanceof HTMLInputElement && node.type === "checkbox")
    node.checked = value === "yes" || value === "true";
  else node.value = value;
}

function setReadOnly(id: (typeof reportIds)[number], value: string): void {
  const node = field(id);
  if (node) node.value = value;
}

function resolveContext(): void {
  const id = valueOf("id");
  const version = valueOf("version");
  const key = `${id}@${version}`;
  const context = id && version ? contexts[key] : undefined;
  const note = byId<HTMLElement>("report-context-note");
  if (context) {
    setReadOnly("format", context.format);
    setReadOnly("page", context.releasePage);
    setReadOnly("toml", context.tomlUrl);
    setReadOnly("digest", context.digest);
    if (note)
      note.textContent = `Pinned validated release: ${context.title} ${context.version} (${context.effectiveStatus}). Changing the ID or version changes this selection.`;
  } else {
    setReadOnly("format", "");
    setReadOnly("page", "");
    setReadOnly("toml", "");
    setReadOnly("digest", "");
    if (note) {
      note.textContent =
        id || version
          ? "That ID and version do not resolve to a release in this build. No nearby version is substituted; the report will leave the release fields blank."
          : "Enter an algorithm ID and version to resolve validated release context from this build.";
    }
  }
}

function buildReport(): string {
  const intent = valueOf("intent") || "correction";
  const label = INTENTS[intent]?.label ?? intent;
  const lines = [
    "AlgSpec contribution report (local draft — not yet submitted)",
    "",
    `Action: ${label} (${intent})`,
    `Algorithm ID: ${valueOf("id") || "Not provided"}`,
    `Exact release version: ${valueOf("version") || "Not provided"}`,
    `Format edition: ${valueOf("format") || "Not provided"}`,
    `Release page: ${valueOf("page") || "Not provided"}`,
    `Pinned TOML URL: ${valueOf("toml") || "Not provided"}`,
    `SHA-256 of original TOML: ${valueOf("digest") || "Not provided"}`,
    `Build snapshot: ${document.querySelector<HTMLMetaElement>('meta[name="algspec-snapshot"]')?.content ?? "Not provided"}`,
    `Page URL: ${window.location.href}`,
    `Section: ${valueOf("section") || "Not provided"}`,
    `Case or scenario ID: ${valueOf("case") || "Not provided"}`,
    `Language / implementation / outcome context: ${valueOf("language") || "Not provided"}`,
    "",
    "Expected behavior or proposed wording:",
    valueOf("expected") || "Not provided",
    "",
    "Observed behavior or current text:",
    valueOf("observed") || "Not provided",
    "",
    "Reproduction steps, measurements or evidence:",
    valueOf("steps") || "Not provided",
    "",
    `Optional public link: ${valueOf("link") || "Not provided"}`,
    `Credit name: ${valueOf("name") || "Not provided"}`,
    `Credit permission: ${valueOf("credit")}`,
    `Public-content and no-secrets confirmation: ${valueOf("safe")}`,
    "",
    "Submission status: not submitted. Copy this report into the GitHub issue form or the announced monitored email route.",
    "The selected release context is preserved even if a recommendation changes later. The digest covers the original TOML only.",
  ];
  return lines.join("\n");
}

function updatePreview(): void {
  const preview = byId<HTMLTextAreaElement>("report-preview");
  if (preview) preview.value = buildReport();
  updateHandoff();
}

function shortIdentifiers(): URLSearchParams {
  const params = new URLSearchParams();
  const entries: Array<[string, string]> = [
    ["algorithm-id", valueOf("id")],
    ["version", valueOf("version")],
    ["section", valueOf("section")],
    ["case-or-scenario", valueOf("case")],
  ];
  for (const [name, value] of entries) if (value) params.set(name, value);
  return params;
}

function updateHandoff(): void {
  const issue = byId<HTMLAnchorElement>("report-issue");
  const email = byId<HTMLAnchorElement>("report-email");
  const intent = valueOf("intent") || "correction";
  const definition = INTENTS[intent] ?? INTENTS.correction;
  const id = valueOf("id");
  const version = valueOf("version");
  const title = `[${definition?.label ?? "Contribution"}] ${id || "general"}${version ? `@${version}` : ""}`;
  if (issue && definition) {
    const params = shortIdentifiers();
    params.set("template", definition.template);
    params.set("title", title);
    issue.href = `https://github.com/algspec/specs/issues/new?${params.toString()}`;
  }
  if (email) {
    if (correctionEmail) {
      const subject = encodeURIComponent(`AlgSpec contribution: ${title}`);
      const body = encodeURIComponent(buildReport());
      email.href = `mailto:${correctionEmail}?subject=${subject}&body=${body}`;
      email.textContent = "Open email draft";
    } else {
      email.href = "/contact/";
    }
  }
}

function saveLocalDraft(): void {
  const data: Record<string, string> = {};
  for (const id of reportIds) data[id] = valueOf(id);
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
  } catch {
    // Local saving is optional; form state still remains in the page.
  }
}

function restoreLocalDraft(): boolean {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const id of reportIds) {
      if (typeof parsed[id] === "string") setValue(id, parsed[id]);
    }
    return true;
  } catch {
    return false;
  }
}

function clearReportForm(): void {
  for (const id of reportIds) {
    setValue(id, id === "intent" ? "correction" : id === "credit" || id === "safe" ? "no" : "");
  }
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing else to clear when storage is unavailable.
  }
  resolveContext();
  updatePreview();
  const feedback = byId<HTMLElement>("report-feedback");
  if (feedback) feedback.textContent = "Saved browser draft cleared.";
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const form = byId<HTMLFormElement>("contribution-form");
const query = new URLSearchParams(window.location.search);
const queryIntent = query.get("intent");
if (queryIntent && INTENTS[queryIntent]) setValue("intent", queryIntent);
if (query.get("id")) setValue("id", query.get("id") ?? "");
if (query.get("version")) setValue("version", query.get("version") ?? "");
if (query.get("section")) setValue("section", query.get("section") ?? "");
if (query.get("case")) setValue("case", query.get("case") ?? "");
if (query.get("problem") && valueOf("expected") === "")
  setValue("expected", query.get("problem") ?? "");
const hasQueryContext = ["intent", "id", "version", "section", "case"].some((name) =>
  query.has(name),
);
if (!hasQueryContext) restoreLocalDraft();
resolveContext();
updatePreview();

form?.addEventListener("input", () => {
  if (
    form.contains(document.activeElement) &&
    (document.activeElement?.id === "id" || document.activeElement?.id === "version")
  ) {
    resolveContext();
  }
  updatePreview();
  saveLocalDraft();
});
form?.addEventListener("change", () => {
  resolveContext();
  updatePreview();
  saveLocalDraft();
});

byId<HTMLButtonElement>("report-refresh")?.addEventListener("click", () => {
  resolveContext();
  updatePreview();
  const feedback = byId<HTMLElement>("report-feedback");
  if (feedback) feedback.textContent = "Preview refreshed from the current form fields.";
});

byId<HTMLButtonElement>("report-copy")?.addEventListener("click", async () => {
  updatePreview();
  const preview = byId<HTMLTextAreaElement>("report-preview");
  const feedback = byId<HTMLElement>("report-feedback");
  const text = preview?.value ?? "";
  try {
    await navigator.clipboard.writeText(text);
    if (feedback)
      feedback.textContent =
        "Copied the report. Pasting it into the chosen destination is still your explicit action.";
  } catch {
    preview?.focus();
    preview?.select();
    if (feedback)
      feedback.textContent =
        "Clipboard access failed. The report preview is selected for manual copying; use Save draft if needed.";
  }
});

byId<HTMLButtonElement>("report-save")?.addEventListener("click", () => {
  updatePreview();
  const preview = byId<HTMLTextAreaElement>("report-preview");
  const intent = valueOf("intent") || "report";
  const id = valueOf("id") || "report";
  const version = valueOf("version");
  downloadText(
    `algspec-${intent}-${id}${version ? `-${version}` : ""}-draft.txt`,
    preview?.value ?? buildReport(),
  );
  const feedback = byId<HTMLElement>("report-feedback");
  if (feedback)
    feedback.textContent = "Draft saved to your downloads. Nothing was sent or published.";
});

byId<HTMLAnchorElement>("report-issue")?.addEventListener("click", (event) => {
  const feedback = byId<HTMLElement>("report-feedback");
  if (valueOf("safe") !== "yes") {
    event.preventDefault();
    if (feedback)
      feedback.textContent =
        "Confirm the public-content and no-secrets statement before opening the issue form.";
    return;
  }
  updatePreview();
  if (feedback) {
    feedback.textContent =
      "GitHub is opening in a new tab. This is not a completed submission: paste the report body and submit the issue there.";
  }
});

byId<HTMLButtonElement>("report-clear")?.addEventListener("click", clearReportForm);

document.querySelectorAll<HTMLElement>("[data-set-intent]").forEach((link) => {
  link.addEventListener("click", () => {
    const intent = link.dataset.setIntent ?? "";
    if (INTENTS[intent]) {
      setValue("intent", intent);
      updatePreview();
    }
  });
});

// ----- Self-identifying authoring workspace -----

const ID_PATTERN = /^(?=.{1,64}$)[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const FORMAT_URL = "https://algspec.org/formats/1.4/";
const IDENTITY_KEYS = ["format", "format_url", "id", "version", "canonical_url"] as const;
const HEADER_FIELDS = [
  "title",
  "summary",
  "status",
  "independent_ai_review",
  "human_review",
  "language",
  "updated",
  "authors",
  "license",
  "origin",
] as const;

const authorId = byId<HTMLInputElement>("author-id");
const authorVersion = byId<HTMLInputElement>("author-version");
const authorDraft = byId<HTMLTextAreaElement>("author-draft");
const authorHeader = byId<HTMLElement>("author-header");
const authorFilename = byId<HTMLElement>("author-filename");
const authorCanonical = byId<HTMLElement>("author-canonical");
const authorWarning = byId<HTMLElement>("author-derive-warning");
const authorFeedback = byId<HTMLElement>("author-feedback");
const authorDiffWrap = byId<HTMLElement>("author-diff-wrap");
const authorDiff = byId<HTMLElement>("author-diff");
const authorApply = byId<HTMLButtonElement>("author-apply-header");
const authorCheckOutput = byId<HTMLElement>("author-check-output");
const authorCheckList = byId<HTMLElement>("author-check-list");
const authorOriginalLink = byId<HTMLAnchorElement>("author-original-download");
const authorUploadNote = byId<HTMLElement>("author-upload-note");

interface DraftIdentity {
  id: string;
  version: string;
  fileName: string;
  canonical: string;
  header: string;
}

let uploadedOriginal: { name: string; bytes: Uint8Array; url: string } | null = null;
let pendingProposed: string | null = null;

function currentIdentity(): DraftIdentity | null {
  const id = authorId?.value.trim() ?? "";
  const version = authorVersion?.value.trim() ?? "";
  if (!ID_PATTERN.test(id) || !VERSION_PATTERN.test(version)) return null;
  const fileName = `${id}-${version}.toml`;
  const canonical = `https://algspec.org/specs/${fileName}`;
  const header = [
    "[spec]",
    'format = "1.4"',
    `format_url = ${JSON.stringify(FORMAT_URL)}`,
    `id = ${JSON.stringify(id)}`,
    `version = ${JSON.stringify(version)}`,
    `canonical_url = ${JSON.stringify(canonical)}`,
  ].join("\n");
  return { id, version, fileName, canonical, header };
}

function invalidateAuthorPreview(): void {
  pendingProposed = null;
  if (authorApply) authorApply.disabled = true;
  if (authorDiffWrap) authorDiffWrap.hidden = true;
  if (authorCheckOutput) authorCheckOutput.hidden = true;
}

function updateDerivedIdentity(): void {
  const identity = currentIdentity();
  if (identity) {
    if (authorFilename) authorFilename.textContent = identity.fileName;
    if (authorCanonical) authorCanonical.textContent = identity.canonical;
    if (authorHeader) authorHeader.textContent = identity.header;
    if (authorWarning) authorWarning.hidden = true;
  } else {
    if (authorFilename) authorFilename.textContent = "—";
    if (authorCanonical) authorCanonical.textContent = "—";
    if (authorHeader)
      authorHeader.textContent =
        '[spec]\nformat = "1.4"\nformat_url = "https://algspec.org/formats/1.4/"\nid = "<valid-id>"\nversion = "<x.y.z>"\ncanonical_url = "https://algspec.org/specs/<valid-id>-<x.y.z>.toml"';
    if (authorWarning) {
      authorWarning.hidden = false;
      authorWarning.textContent =
        "Enter a valid algorithm ID (up to 64 lowercase letters, digits and single hyphens; prefer a spelled-out name with meaningful qualifiers) and a three-part version without leading zeros. The derived filename, canonical URL and header update only when both are valid.";
    }
  }
  invalidateAuthorPreview();
}

function ensureIdentityHeader(text: string, identity: DraftIdentity): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.length === 0 ? [] : text.split(/\r?\n/);
  const values: Record<(typeof IDENTITY_KEYS)[number], string> = {
    format: "1.4",
    format_url: FORMAT_URL,
    id: identity.id,
    version: identity.version,
    canonical_url: identity.canonical,
  };
  const specIndex = lines.findIndex((line) => /^\s*\[spec\]\s*(?:#.*)?$/.test(line));
  if (specIndex === -1) {
    const headerLines = IDENTITY_KEYS.map((key) => `${key} = ${JSON.stringify(values[key])}`);
    return ["[spec]", ...headerLines, "", ...lines].join(eol);
  }
  let blockEnd = lines.length;
  for (let index = specIndex + 1; index < lines.length; index += 1) {
    if (/^\s*\[/.test(lines[index] ?? "")) {
      blockEnd = index;
      break;
    }
  }
  const replaced = new Set<string>();
  for (let index = specIndex + 1; index < blockEnd; index += 1) {
    const line = lines[index] ?? "";
    const match = /^(\s*)([A-Za-z0-9_-]+)(\s*)=/.exec(line);
    if (!match) continue;
    const key = match[2] as (typeof IDENTITY_KEYS)[number];
    if (!IDENTITY_KEYS.includes(key) || replaced.has(key)) continue;
    lines[index] = `${match[1] ?? ""}${key} = ${JSON.stringify(values[key])}`;
    replaced.add(key);
  }
  const missing = IDENTITY_KEYS.filter((key) => !replaced.has(key)).map(
    (key) => `${key} = ${JSON.stringify(values[key])}`,
  );
  lines.splice(specIndex + 1, 0, ...missing);
  return lines.join(eol);
}

type DiffLine = { kind: "same" | "remove" | "add"; text: string };

function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.length === 0 ? [] : before.split(/\r?\n/);
  const b = after.length === 0 ? [] : after.split(/\r?\n/);
  const rows = a.length;
  const cols = b.length;
  const table: Uint32Array[] = Array.from({ length: rows + 1 }, () => new Uint32Array(cols + 1));
  for (let i = rows - 1; i >= 0; i -= 1) {
    const row = table[i];
    const next = table[i + 1];
    if (!row || !next) continue;
    for (let j = cols - 1; j >= 0; j -= 1) {
      row[j] = a[i] === b[j] ? (next[j + 1] ?? 0) + 1 : Math.max(next[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (a[i] === b[j] && a[i] !== undefined && b[j] !== undefined) {
      result.push({ kind: "same", text: a[i] ?? "" });
      i += 1;
      j += 1;
    } else if ((table[i + 1]?.[j] ?? 0) >= (table[i]?.[j + 1] ?? 0)) {
      result.push({ kind: "remove", text: a[i] ?? "" });
      i += 1;
    } else {
      result.push({ kind: "add", text: b[j] ?? "" });
      j += 1;
    }
  }
  while (i < rows) result.push({ kind: "remove", text: a[i++] ?? "" });
  while (j < cols) result.push({ kind: "add", text: b[j++] ?? "" });
  return result;
}

function formatDiff(entries: DiffLine[]): string {
  return entries
    .map(
      (entry) =>
        `${entry.kind === "same" ? " " : entry.kind === "remove" ? "-" : "+"} ${entry.text}`,
    )
    .join("\n");
}

function setOriginalDownload(original: { name: string; bytes: Uint8Array }): void {
  if (uploadedOriginal?.url) URL.revokeObjectURL(uploadedOriginal.url);
  const blob = new Blob([original.bytes.slice().buffer], { type: "application/octet-stream" });
  uploadedOriginal = { name: original.name, bytes: original.bytes, url: URL.createObjectURL(blob) };
  if (authorOriginalLink) {
    authorOriginalLink.href = uploadedOriginal.url;
    authorOriginalLink.download = original.name;
    authorOriginalLink.hidden = false;
  }
}

function authorMessage(message: string): void {
  if (authorFeedback) authorFeedback.textContent = message;
}

function lineForField(text: string, key: string): string {
  const lines = text.split(/\r?\n/);
  const pattern = new RegExp(`^\\s*${key}\\s*=`);
  const index = lines.findIndex((line) => pattern.test(line));
  return index >= 0 ? ` (line ${index + 1})` : "";
}

authorId?.addEventListener("input", updateDerivedIdentity);
authorVersion?.addEventListener("input", updateDerivedIdentity);

authorDraft?.addEventListener("input", () => {
  invalidateAuthorPreview();
});

byId<HTMLButtonElement>("author-copy-header")?.addEventListener("click", async () => {
  const identity = currentIdentity();
  if (!identity) {
    authorMessage("Enter a valid ID and version before copying the header.");
    return;
  }
  try {
    await navigator.clipboard.writeText(identity.header);
    authorMessage("Copied the identity header.");
  } catch {
    authorMessage(
      "Clipboard access failed. The identity header above is selectable for manual copying.",
    );
  }
});

byId<HTMLButtonElement>("author-preview-header")?.addEventListener("click", () => {
  const identity = currentIdentity();
  if (!identity) {
    authorMessage("Enter a valid ID and version before previewing a header change.");
    return;
  }
  if (!authorDraft) return;
  const before = authorDraft.value;
  const proposed = ensureIdentityHeader(before, identity);
  pendingProposed = proposed;
  const entries = lineDiff(before, proposed);
  const changed = entries.some((entry) => entry.kind !== "same");
  if (authorDiff) authorDiff.textContent = formatDiff(entries);
  if (authorDiffWrap) authorDiffWrap.hidden = false;
  if (authorApply) authorApply.disabled = !changed;
  authorMessage(
    changed
      ? "Diff prepared below. The draft is unchanged until you choose Apply. The original bytes remain available for download."
      : "The identity header already matches the derived values; no draft change is needed.",
  );
});

authorApply?.addEventListener("click", () => {
  if (!pendingProposed || !authorDraft) return;
  const original = {
    name: uploadedOriginal?.name ?? "original-draft.toml",
    bytes: uploadedOriginal?.bytes ?? new TextEncoder().encode(authorDraft.value),
  };
  if (!uploadedOriginal) setOriginalDownload(original);
  authorDraft.value = pendingProposed;
  pendingProposed = null;
  authorApply.disabled = true;
  authorMessage(
    "Applied the identity header change to the draft. The original bytes remain downloadable above; no file was uploaded or published.",
  );
});

byId<HTMLInputElement>("author-upload")?.addEventListener("change", async (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.files || input.files.length === 0) return;
  const file = input.files[0];
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    if (authorDraft) authorDraft.value = text;
    setOriginalDownload({ name: file.name, bytes });
    invalidateAuthorPreview();
    const identity = currentIdentity();
    if (authorUploadNote) {
      const expected =
        identity?.fileName ?? "a valid <id>-<version>.toml name after entering ID and version";
      authorUploadNote.textContent =
        `${file.name} loaded (${bytes.length} bytes). Original bytes are retained for diff and download. Expected publication filename: ${expected}.` +
        (identity && identity.fileName !== file.name
          ? " The local filename differs; save a correctly named copy with the derived name. The contents are not renamed or modified automatically."
          : "");
    }
    authorMessage("Uploaded draft loaded locally. Preview the header change before applying it.");
  } catch {
    authorMessage("The uploaded file could not be read as text. No change was made.");
  }
});

async function loadTemplate(path: string, label: string): Promise<void> {
  if (!authorDraft) return;
  try {
    const response = await fetch(path, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    authorDraft.value = await response.text();
    invalidateAuthorPreview();
    authorMessage(
      `${label} loaded into the draft. Review the diff before changing an existing uploaded file.`,
    );
  } catch {
    authorMessage(
      `The ${label.toLowerCase()} could not be loaded. Use the link on the page or retry.`,
    );
  }
}

byId<HTMLButtonElement>("author-load-starter")?.addEventListener(
  "click",
  () => void loadTemplate("/templates/starter.toml", "Starter file"),
);
byId<HTMLButtonElement>("author-load-example")?.addEventListener(
  "click",
  () => void loadTemplate("/templates/example.toml", "Complete example"),
);

byId<HTMLButtonElement>("author-check")?.addEventListener("click", async () => {
  if (!authorDraft) return;
  const text = authorDraft.value;
  const identity = currentIdentity();
  const messages: string[] = [];
  if (!identity)
    messages.push("Identity inputs are invalid; derived filename and URLs cannot be checked.");
  if (text.trim().length === 0) {
    messages.push("Draft is empty.");
  } else {
    try {
      const { parse } = await import("smol-toml");
      const parsed = parse(text) as Record<string, unknown>;
      const spec = parsed.spec;
      if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
        messages.push("Missing [spec] table.");
      } else {
        const specRecord = spec as Record<string, unknown>;
        for (const key of IDENTITY_KEYS) {
          if (!(key in specRecord)) messages.push(`[spec].${key} is missing.`);
        }
        if (specRecord.format !== "1.4")
          messages.push(
            ["1.0", "1.1", "1.2", "1.3"].includes(String(specRecord.format))
              ? `[spec].format is ${String(specRecord.format)} (legacy). New releases must use "1.4"${lineForField(text, "format")}; legacy files remain readable.`
              : `[spec].format must be the string "1.4"${lineForField(text, "format")}.`,
          );
        if (specRecord.format_url !== FORMAT_URL)
          messages.push(
            `[spec].format_url must equal https://algspec.org/formats/1.4/${lineForField(text, "format_url")}.`,
          );
        if (
          specRecord.status !== undefined &&
          !["draft", "published", "withdrawn"].includes(String(specRecord.status))
        ) {
          messages.push(
            `[spec].status is not a recognized 1.4 status${lineForField(text, "status")}.`,
          );
        }
        for (const key of ["independent_ai_review", "human_review"] as const) {
          const value = specRecord[key];
          if (
            value !== undefined &&
            (typeof value !== "string" ||
              (value !== "" && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)))
          ) {
            messages.push(
              `[spec].${key} must be "" or a quoted YYYY-MM-DD date${lineForField(text, key)}.`,
            );
          }
        }
        if (identity) {
          if (specRecord.id !== identity.id)
            messages.push(
              `[spec].id does not match the derived ID ${identity.id}${lineForField(text, "id")}.`,
            );
          if (specRecord.version !== identity.version)
            messages.push(
              `[spec].version does not match ${identity.version}${lineForField(text, "version")}.`,
            );
          if (specRecord.canonical_url === undefined) {
            messages.push(
              "canonical_url is missing: allowed only for an unpublished draft and required before catalog publication.",
            );
          } else if (specRecord.canonical_url !== identity.canonical) {
            messages.push(
              `canonical_url does not equal the derived versioned TOML URL${lineForField(text, "canonical_url")}.`,
            );
          }
        }
        for (const key of HEADER_FIELDS) {
          if (specRecord[key] === undefined)
            messages.push(`[spec].${key} is missing (basic header check only).`);
        }
      }
      const classification = parsed.classification;
      const properties =
        classification && typeof classification === "object" && !Array.isArray(classification)
          ? (classification as Record<string, unknown>).properties
          : undefined;
      const randomized = Array.isArray(properties) && properties.includes("randomized");
      const hasRandomness = parsed.randomness !== undefined;
      if (randomized && !hasRandomness)
        messages.push(
          "Randomized format 1.4 entries require the closed [randomness] table with all eight attributes (basic check only).",
        );
      if (!randomized && hasRandomness)
        messages.push(
          "The [randomness] table is permitted only when classification.properties includes randomized (basic check only).",
        );
      if (uploadedOriginal && identity && uploadedOriginal.name !== identity.fileName) {
        messages.push(
          `Uploaded filename ${uploadedOriginal.name} differs from expected ${identity.fileName}; save a correctly named copy.`,
        );
      }
      if (messages.length === 0) {
        messages.push(
          "Basic header fields parse and match the derived identity. This is not conformance, evidence or publication eligibility.",
        );
      }
    } catch (error) {
      messages.push(
        `TOML syntax could not be parsed: ${error instanceof Error ? error.message : "unknown parse error"}.`,
      );
    }
  }
  if (authorCheckList) {
    authorCheckList.replaceChildren();
    for (const message of messages) {
      const item = document.createElement("li");
      item.textContent = message;
      authorCheckList.append(item);
    }
  }
  if (authorCheckOutput) authorCheckOutput.hidden = false;
});

byId<HTMLButtonElement>("author-save")?.addEventListener("click", () => {
  if (!authorDraft) return;
  const identity = currentIdentity();
  if (!identity) {
    authorMessage("Enter a valid ID and version before saving the proposed file.");
    return;
  }
  if (authorDraft.value.length === 0) {
    authorMessage("The draft is empty; nothing was saved.");
    return;
  }
  downloadText(identity.fileName, authorDraft.value);
  authorMessage(
    `Saved the current draft text as ${identity.fileName} in your downloads. This does not validate, submit or publish it.`,
  );
});

updateDerivedIdentity();

export {};
