// Powers the local discovery preview, task-aware capability editor, relationship picker and connection request builder.
// Not responsible for authoritative validation, publishing or automatic linking from prose.
// Loaded only by pages/contribute/index.astro.
interface ContextTask {
  id: string;
  label: string;
  definition: string;
  provisional: boolean;
  capabilities: string[];
}
interface ContextCapability {
  key: string;
  label: string;
  definition: string;
  tasks: string[];
}
interface ContextMethod {
  id: string;
  title: string;
  summary: string;
  aliases: string[];
  tasks: string[];
  recommendedVersion: string | null;
  previewVersion: string | null;
  versions: string[];
}
interface ContextKind {
  kind: string;
  reverse: string;
  label: string;
}
interface DiscoveryContext {
  snapshot: string;
  taskSynonyms: Record<string, string>;
  tasks: ContextTask[];
  capabilities: ContextCapability[];
  methods: ContextMethod[];
  kinds: ContextKind[];
}

interface RelationProposal {
  kind: string;
  target: string;
  entry?: string;
  version?: string;
  reason: string;
  conditions?: string;
  sources?: string[];
}

const contextNode = document.querySelector<HTMLScriptElement>("#discovery-context");
const context: DiscoveryContext = contextNode?.textContent
  ? (JSON.parse(contextNode.textContent) as DiscoveryContext)
  : {
      snapshot: "",
      taskSynonyms: {},
      tasks: [],
      capabilities: [],
      methods: [],
      kinds: [],
    };

function byId<T extends HTMLElement>(id: string): T | null {
  return document.querySelector<T>(`#${id}`);
}
function linesOf(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
function commaOf(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}
function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}
function resolveTask(id: string): string {
  return context.taskSynonyms[id] ?? id;
}
function kindInfo(kind: string): ContextKind {
  return context.kinds.find((item) => item.kind === kind) ?? { kind, reverse: kind, label: kind };
}
function tomlString(value: string): string {
  return JSON.stringify(value);
}
function copyText(text: string, feedback: HTMLElement | null, fallback: HTMLElement | null): void {
  if (!text) {
    if (feedback) feedback.textContent = "Nothing to copy yet.";
    return;
  }
  navigator.clipboard
    .writeText(text)
    .then(() => {
      if (feedback) feedback.textContent = "Copied to clipboard. Nothing was sent or published.";
    })
    .catch(() => {
      if (fallback instanceof HTMLTextAreaElement) {
        fallback.focus();
        fallback.select();
      }
      if (feedback)
        feedback.textContent =
          "Clipboard access failed. Select the text shown nearby for manual copying.";
    });
}

// ----- Search result and task placement preview -----
const titleInput = byId<HTMLInputElement>("discovery-title");
const summaryInput = byId<HTMLTextAreaElement>("discovery-summary");
const tasksInput = byId<HTMLInputElement>("discovery-tasks");
const problemsInput = byId<HTMLTextAreaElement>("discovery-problems");
const searchTermsInput = byId<HTMLTextAreaElement>("discovery-search-terms");
const aliasesInput = byId<HTMLTextAreaElement>("discovery-aliases");
const applicationsInput = byId<HTMLTextAreaElement>("discovery-applications");
const conditionInput = byId<HTMLInputElement>("discovery-condition");
const drawbackInput = byId<HTMLInputElement>("discovery-drawback");
const queryInput = byId<HTMLInputElement>("discovery-query");
const searchPreview = byId<HTMLElement>("discovery-search-preview");
const taskPreview = byId<HTMLElement>("discovery-task-preview");

const capValues = new Map<string, "true" | "false">();
const proposals: RelationProposal[] = [];

function selectedTaskIds(): string[] {
  return unique(commaOf(tasksInput?.value ?? "").map(resolveTask));
}

function tokenize(value: string): string[] {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .split(/[^a-z0-9+#-]+/)
    .filter(Boolean);
}

function previewSearchResult(): void {
  if (!searchPreview) return;
  searchPreview.replaceChildren();
  const title = titleInput?.value.trim() || "Untitled draft";
  const summary = summaryInput?.value.trim() || "No summary yet.";
  const problems = linesOf(problemsInput?.value ?? "");
  const searchTerms = linesOf(searchTermsInput?.value ?? "");
  const aliases = linesOf(aliasesInput?.value ?? "");
  const applications = linesOf(applicationsInput?.value ?? "");
  const condition =
    conditionInput?.value.trim() || applications[0] || "No selection condition yet.";
  const drawback = drawbackInput?.value.trim() || "Unspecified";

  const h3 = document.createElement("h3");
  h3.className = "result-title";
  const link = document.createElement("a");
  link.href = "#authoring";
  link.textContent = title;
  h3.append(link);
  searchPreview.append(h3);

  const meta = document.createElement("p");
  meta.className = "meta-line";
  const pieces = ["v0.1.0 (preview)", "Draft — not independently reviewed", "Local preview"];
  for (const piece of pieces) {
    const span = document.createElement("span");
    span.textContent = piece;
    meta.append(span);
  }
  searchPreview.append(meta);

  const query = queryInput?.value.trim() ?? "";
  if (query) {
    const tokens = tokenize(query);
    const fields: Array<[string, string, string[]]> = [
      ["problem phrase", "problem phrase", problems],
      ["alias", "alias", aliases],
      ["search term", "search term", searchTerms],
      [
        "task phrase",
        "task",
        selectedTaskIds().concat(
          context.tasks
            .filter((task) => selectedTaskIds().includes(task.id))
            .map((task) => task.label),
        ),
      ],
      ["application", "application", applications],
      ["summary", "summary", [summary]],
      ["drawback / assessment", "assessment text", [drawback]],
    ];
    let reason: string | null = null;
    for (const [kind, , values] of fields) {
      const match = values.find((value) => {
        const fieldTokens = new Set(tokenize(value));
        return tokens.length > 0 && tokens.every((token) => fieldTokens.has(token));
      });
      if (match) {
        reason = `Matched ${kind} “${match}”`;
        break;
      }
    }
    if (!reason) {
      const partial = fields.find(([, , values]) =>
        values.some((value) => {
          const fieldTokens = new Set(tokenize(value));
          return tokens.some((token) => fieldTokens.has(token));
        }),
      );
      reason = partial
        ? `Partial ${partial[0]} match; draft preview only.`
        : `No local ${labelPlaceholder(query)} match in the preview fields.`;
    }
    const reasonP = document.createElement("p");
    reasonP.className = "small";
    const strong = document.createElement("strong");
    strong.textContent = "Match reason preview: ";
    reasonP.append(strong, document.createTextNode(reason));
    searchPreview.append(reasonP);
  }

  const dl = document.createElement("dl");
  dl.className = "result-fields";
  for (const [label, value] of [
    ["Problem", problems[0] ?? summary],
    ["Selection advice", condition],
    ["Main drawback", drawback],
  ] as const) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dl.append(dt, dd);
  }
  searchPreview.append(dl);
  const note = document.createElement("p");
  note.className = "small muted";
  note.textContent = "Preview only; no exact release is selected and no publication is implied.";
  searchPreview.append(note);
}

function labelPlaceholder(query: string): string {
  return tokenize(query).length === 1 ? "token" : "phrase";
}

function previewTasksAndCapabilities(): void {
  const resolved = selectedTaskIds();
  if (taskPreview) {
    taskPreview.replaceChildren();
    const heading = document.createElement("p");
    heading.className = "small";
    const strong = document.createElement("strong");
    strong.textContent = `Task placement preview (${resolved.length}): `;
    taskPreview.append(strong);
    if (resolved.length === 0) {
      taskPreview.append(document.createTextNode("enter one or more task IDs above."));
    } else {
      const list = document.createElement("ul");
      list.className = "task-list";
      for (const taskId of resolved) {
        const task = context.tasks.find((item) => item.id === taskId);
        const li = document.createElement("li");
        const link = document.createElement("a");
        link.href = `/tasks/${encodeURIComponent(taskId)}/`;
        link.textContent = task?.label ?? taskId;
        li.append(link);
        const detail = document.createElement("span");
        detail.className = "small muted";
        detail.textContent = task
          ? ` — ${task.provisional ? "provisional task; pending definition. " : ""}${task.definition}`
          : " — unfamiliar task ID; it becomes a provisional task with a pending-definition notice.";
        li.append(detail);
        list.append(li);
      }
      taskPreview.append(heading, list);
      const related = context.methods
        .filter((method) => method.tasks.some((task) => resolved.includes(task)))
        .slice(0, 6);
      const relatedP = document.createElement("p");
      relatedP.className = "small muted";
      relatedP.textContent =
        related.length === 0
          ? "Related-method preview: no existing catalog method shares these tasks yet."
          : `Related-method preview: ${related.map((method) => `${method.title} (${method.id})`).join("; ")}.`;
      taskPreview.append(relatedP);
    }
  }
  renderCapabilityEditor();
}

// ----- Capability editor -----
const capabilityEditor = byId<HTMLElement>("capability-editor");
const capabilitySnippet = byId<HTMLElement>("capability-snippet");
const capabilityFeedback = byId<HTMLElement>("capability-feedback");

function capabilityDefinitionsForTasks(): ContextCapability[] {
  const tasks = selectedTaskIds();
  return context.capabilities.filter((capability) =>
    capability.tasks.some((task) => tasks.includes(task)),
  );
}

function capabilityToml(): string {
  const keys = [...capValues.keys()].sort();
  if (keys.length === 0) return "";
  return ["[capabilities]", ...keys.map((key) => `${key} = ${capValues.get(key) === "true"}`)].join(
    "\n",
  );
}

function renderCapabilitySnippet(): void {
  if (capabilitySnippet) capabilitySnippet.textContent = capabilityToml();
  const requestInput = byId<HTMLInputElement>("capability-request-key");
  const requestLink = byId<HTMLAnchorElement>("capability-request-link");
  if (requestLink && requestInput) {
    const key = requestInput.value.trim();
    const tasks = selectedTaskIds();
    if (!key) {
      requestLink.href = "/contribute/#report-form";
      requestLink.textContent = "Build a registration request with the selected tasks";
    } else {
      const params = new URLSearchParams({
        template: "capability-registration.yml",
        title: `[capability] Register ${key}`,
        "capability-key": key,
      });
      const task = tasks[0];
      if (task) params.set("task", task);
      requestLink.href = `https://github.com/algspec/specs/issues/new?${params.toString()}`;
      requestLink.textContent = `Request registration of ${key}${task ? ` for ${task}` : ""} in the specs repository`;
    }
  }
}

function renderCapabilityEditor(): void {
  if (!capabilityEditor) return;
  capabilityEditor.replaceChildren();
  const definitions = capabilityDefinitionsForTasks();
  const tasks = selectedTaskIds();
  if (tasks.length === 0) {
    const p = document.createElement("p");
    p.className = "small muted";
    p.textContent =
      "Choose one or more tasks above to load the capabilities registered for those tasks.";
    capabilityEditor.append(p);
    renderCapabilitySnippet();
    return;
  }
  if (definitions.length === 0) {
    const p = document.createElement("p");
    p.className = "small muted";
    p.textContent =
      "No registered capability applies to these tasks. You can request a new capability registration below; unfamiliar keys still require an applicable registration before admission.";
    capabilityEditor.append(p);
    renderCapabilitySnippet();
    return;
  }
  for (const definition of definitions) {
    const field = document.createElement("div");
    field.className = "field";
    const label = document.createElement("label");
    label.htmlFor = `capability-value-${definition.key}`;
    label.textContent = `${definition.label} — ${definition.key}`;
    const description = document.createElement("p");
    description.className = "small muted";
    description.textContent = `${definition.definition} Applicable tasks: ${definition.tasks.join(", ")}.`;
    const defLink = document.createElement("a");
    defLink.href = `/formats/1.2/#capability-${definition.key}`;
    defLink.textContent = " Registered definition";
    description.append(defLink);
    const select = document.createElement("select");
    select.id = `capability-value-${definition.key}`;
    select.dataset.capabilityKey = definition.key;
    for (const [value, text] of [
      ["", "Unset (omit; unknown)"],
      ["true", "True — affirm proposition"],
      ["false", "False — deny proposition"],
    ] as const) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      select.append(option);
    }
    select.value = capValues.get(definition.key) ?? "";
    select.addEventListener("change", () => {
      if (select.value === "true" || select.value === "false") {
        capValues.set(definition.key, select.value);
      } else {
        capValues.delete(definition.key);
      }
      renderCapabilitySnippet();
    });
    field.append(label, description, select);
    capabilityEditor.append(field);
  }
  renderCapabilitySnippet();
}

for (const input of [
  titleInput,
  summaryInput,
  tasksInput,
  problemsInput,
  searchTermsInput,
  aliasesInput,
  applicationsInput,
  conditionInput,
  drawbackInput,
  queryInput,
]) {
  input?.addEventListener("input", () => {
    previewSearchResult();
    if (input === tasksInput) previewTasksAndCapabilities();
  });
}
byId<HTMLInputElement>("capability-request-key")?.addEventListener(
  "input",
  renderCapabilitySnippet,
);
byId<HTMLButtonElement>("capability-copy")?.addEventListener("click", () => {
  const text = capabilityToml();
  copyText(text, capabilityFeedback, capabilitySnippet);
  if (!text && capabilityFeedback)
    capabilityFeedback.textContent = "No capability values are set; the optional table is omitted.";
});
byId<HTMLButtonElement>("capability-clear")?.addEventListener("click", () => {
  capValues.clear();
  renderCapabilityEditor();
  if (capabilityFeedback) capabilityFeedback.textContent = "All capability values reset to Unset.";
});

// ----- Relationship picker and proposal diff -----
const relationshipSearch = byId<HTMLInputElement>("relationship-search");
const relationshipKind = byId<HTMLSelectElement>("relationship-kind");
const relationshipResults = byId<HTMLElement>("relationship-results");
const relationshipExternal = byId<HTMLInputElement>("relationship-target-external");
const relationshipVersion = byId<HTMLInputElement>("relationship-version");
const relationshipReason = byId<HTMLTextAreaElement>("relationship-reason");
const relationshipConditions = byId<HTMLTextAreaElement>("relationship-conditions");
const relationshipSources = byId<HTMLInputElement>("relationship-sources");
const relationshipConfirm = byId<HTMLInputElement>("relationship-confirm");
const relationshipConfirmLabel = byId<HTMLElement>("relationship-confirm-label");
const relationshipAdd = byId<HTMLButtonElement>("relationship-add");
const relationshipPreviewButton = byId<HTMLButtonElement>("relationship-preview");
const relationshipPreviewOutput = byId<HTMLElement>("relationship-preview-output");
const relationshipSnippet = byId<HTMLElement>("relationship-snippet");
const relationshipProposalList = byId<HTMLUListElement>("relationship-proposal-list");
const discoveryFeedback = byId<HTMLElement>("discovery-feedback");

let selectedTarget: ContextMethod | null = null;

function renderRelationshipResults(): void {
  if (!relationshipResults) return;
  const query = relationshipSearch?.value.trim().toLowerCase() ?? "";
  const matches = context.methods
    .filter((method) => {
      if (!query) return true;
      return (
        method.id.toLowerCase().includes(query) ||
        method.title.toLowerCase().includes(query) ||
        method.aliases.some((alias) => alias.toLowerCase().includes(query))
      );
    })
    .slice(0, 8);
  relationshipResults.replaceChildren();
  if (matches.length === 0) {
    const p = document.createElement("p");
    p.className = "small muted";
    p.textContent =
      "No catalog title or alias matched. Use the external target field to name a method without a catalog link; prose matches never create links automatically.";
    relationshipResults.append(p);
    return;
  }
  for (const method of matches) {
    const card = document.createElement("div");
    card.className = "result-item";
    const heading = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = method.title;
    heading.append(strong, document.createTextNode(` — ${method.id}`));
    const summary = document.createElement("p");
    summary.className = "small muted";
    summary.textContent = method.summary;
    const aliases = document.createElement("p");
    aliases.className = "small muted";
    aliases.textContent =
      method.aliases.length > 0 ? `Aliases: ${method.aliases.join("; ")}` : "No aliases listed.";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button-secondary";
    button.textContent = `Select ${method.id}`;
    button.addEventListener("click", () => {
      selectedTarget = method;
      if (relationshipConfirm) relationshipConfirm.checked = false;
      if (relationshipConfirmLabel)
        relationshipConfirmLabel.textContent = `I confirm the permanent target ID ${method.id} (${method.title}).`;
      if (relationshipExternal) relationshipExternal.value = "";
      if (relationshipVersion)
        relationshipVersion.placeholder = `Optional; available: ${method.versions.join(", ") || "none"}`;
      renderRelationshipPreview();
    });
    card.append(heading, summary, aliases, button);
    relationshipResults.append(card);
  }
}

function currentRelation(): {
  relation: RelationProposal | null;
  error: string | null;
  external: boolean;
} {
  const kind = relationshipKind?.value ?? "alternative";
  const externalName = relationshipExternal?.value.trim() ?? "";
  const target = externalName ? null : selectedTarget;
  const reason = relationshipReason?.value.trim() ?? "";
  const conditions = relationshipConditions?.value.trim() ?? "";
  const version = relationshipVersion?.value.trim() ?? "";
  const sources = commaOf(relationshipSources?.value ?? "");
  if (!target && !externalName)
    return {
      relation: null,
      error: "Choose a catalog target and confirm its ID, or enter an external target name.",
      external: false,
    };
  if (target && !relationshipConfirm?.checked)
    return {
      relation: null,
      error: `Confirm the permanent target ID ${target.id} before adding a catalog link.`,
      external: false,
    };
  if (externalName && version)
    return {
      relation: null,
      error: "An external target cannot carry a version pin; omit version or select a catalog ID.",
      external: true,
    };
  if (target && version && !target.versions.includes(version))
    return {
      relation: null,
      error: `Version ${version} is not a published release of ${target.id}.`,
      external: false,
    };
  if (!reason)
    return {
      relation: null,
      error: "A reason describing the technical tradeoff is required.",
      external: Boolean(externalName),
    };
  if ((kind === "superseded-by" || kind === "supersedes") && !conditions)
    return {
      relation: null,
      error: `A ${kind} relation requires applicable conditions.`,
      external: Boolean(externalName),
    };
  if (kind === "compared-with" && sources.length === 0)
    return {
      relation: null,
      error: "A compared-with relation requires at least one comparison source ID.",
      external: Boolean(externalName),
    };
  const relation: RelationProposal = {
    kind,
    target: target ? target.title : externalName,
    ...(target ? { entry: target.id } : {}),
    ...(target && version ? { version } : {}),
    reason,
    ...(conditions ? { conditions } : {}),
    ...(sources.length > 0 ? { sources } : {}),
  };
  return { relation, error: null, external: Boolean(externalName) };
}

function relationToml(relation: RelationProposal): string {
  const lines = [
    "[[relations]]",
    `kind = ${tomlString(relation.kind)}`,
    `target = ${tomlString(relation.target)}`,
  ];
  if (relation.entry) lines.push(`entry = ${tomlString(relation.entry)}`);
  if (relation.version) lines.push(`version = ${tomlString(relation.version)}`);
  lines.push(`reason = ${tomlString(relation.reason)}`);
  if (relation.conditions) lines.push(`conditions = ${tomlString(relation.conditions)}`);
  if (relation.sources && relation.sources.length > 0)
    lines.push(`sources = [${relation.sources.map(tomlString).join(", ")}]`);
  return lines.join("\n");
}

function renderRelationshipPreview(): void {
  if (!relationshipPreviewOutput) return;
  const { relation, error, external } = currentRelation();
  relationshipPreviewOutput.replaceChildren();
  const kind = kindInfo(relationshipKind?.value ?? "alternative");
  const info = document.createElement("p");
  info.className = "small";
  info.textContent = `Reverse label on the target: “${kind.reverse}”. ${
    selectedTarget && !external
      ? `A link from ${selectedTarget.id} will appear on /specs/${selectedTarget.id}/ under incoming references.`
      : "An external target remains readable text and has no catalog reverse link."
  }`;
  relationshipPreviewOutput.append(info);
  if (error) {
    const notice = document.createElement("p");
    notice.className = "small";
    notice.setAttribute("role", "alert");
    notice.textContent = error;
    relationshipPreviewOutput.append(notice);
  }
  if (relationshipSnippet) relationshipSnippet.textContent = relation ? relationToml(relation) : "";
  if (relationshipAdd) relationshipAdd.disabled = relation === null;
}

relationshipSearch?.addEventListener("input", renderRelationshipResults);
relationshipKind?.addEventListener("change", renderRelationshipPreview);
relationshipExternal?.addEventListener("input", () => {
  if (relationshipExternal?.value.trim()) {
    if (relationshipConfirm) relationshipConfirm.checked = false;
    if (relationshipConfirmLabel)
      relationshipConfirmLabel.textContent =
        "External name: no catalog ID requires confirmation. A later matching publication is queued for review.";
  }
  renderRelationshipPreview();
});
relationshipVersion?.addEventListener("input", renderRelationshipPreview);
relationshipReason?.addEventListener("input", renderRelationshipPreview);
relationshipConditions?.addEventListener("input", renderRelationshipPreview);
relationshipSources?.addEventListener("input", renderRelationshipPreview);
relationshipConfirm?.addEventListener("change", renderRelationshipPreview);
relationshipPreviewButton?.addEventListener("click", renderRelationshipPreview);
relationshipAdd?.addEventListener("click", () => {
  const { relation, error } = currentRelation();
  if (!relation) {
    if (discoveryFeedback)
      discoveryFeedback.textContent = error ?? "Complete the relationship fields.";
    renderRelationshipPreview();
    return;
  }
  proposals.push(relation);
  renderProposalList();
  if (discoveryFeedback)
    discoveryFeedback.textContent = `Added ${relation.kind} relation toward ${relation.target} to the local proposal. The draft is unchanged until copied or previewed.`;
});

function renderProposalList(): void {
  if (!relationshipProposalList) return;
  relationshipProposalList.replaceChildren();
  proposals.forEach((relation, index) => {
    const li = document.createElement("li");
    const strong = document.createElement("strong");
    strong.textContent = `${relation.kind} → ${relation.target}`;
    li.append(
      strong,
      document.createTextNode(
        ` (${relation.entry ?? "external"}${relation.version ? `@${relation.version}` : ""}): ${relation.reason} `,
      ),
    );
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "button-quiet";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      proposals.splice(index, 1);
      renderProposalList();
    });
    li.append(remove);
    relationshipProposalList.append(li);
  });
}

function discoveryToml(): string {
  const blocks: string[] = [];
  const problems = linesOf(problemsInput?.value ?? "");
  const searchTerms = linesOf(searchTermsInput?.value ?? "");
  const applications = linesOf(applicationsInput?.value ?? "");
  if (problems.length > 0 || searchTerms.length > 0 || applications.length > 0) {
    const lines = ["[discovery]"];
    if (problems.length > 0) lines.push(`problems = [${problems.map(tomlString).join(", ")}]`);
    if (searchTerms.length > 0)
      lines.push(`search_terms = [${searchTerms.map(tomlString).join(", ")}]`);
    if (applications.length > 0)
      lines.push(`common_applications = [${applications.map(tomlString).join(", ")}]`);
    blocks.push(lines.join("\n"));
  }
  const capabilityBlock = capabilityToml();
  if (capabilityBlock) blocks.push(capabilityBlock);
  for (const relation of proposals) blocks.push(relationToml(relation));
  return blocks.join("\n\n");
}

// Minimal line diff shared with the authoring workspace.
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

function relationKey(relation: unknown): string {
  if (relation === null || typeof relation !== "object") return JSON.stringify(relation);
  const record = relation as Record<string, unknown>;
  return `${String(record.kind ?? "")}:${String(record.entry ?? "")}:${String(record.target ?? "")}:${String(record.version ?? "")}`;
}

async function previewDiscoveryDiff(): Promise<void> {
  const diffPre = byId<HTMLElement>("discovery-diff");
  const diffOutput = byId<HTMLElement>("discovery-diff-output");
  const affected = byId<HTMLElement>("discovery-affected-views");
  if (!diffPre || !diffOutput || !affected) return;
  const draft = byId<HTMLTextAreaElement>("author-draft")?.value ?? "";
  let parsed: Record<string, unknown> = {};
  if (draft.trim().length > 0) {
    try {
      const { parse } = await import("smol-toml");
      parsed = parse(draft) as Record<string, unknown>;
    } catch (error) {
      if (discoveryFeedback)
        discoveryFeedback.textContent = `The current draft could not be parsed for comparison: ${error instanceof Error ? error.message : "invalid TOML"}.`;
      return;
    }
  }
  const classification =
    parsed.classification &&
    typeof parsed.classification === "object" &&
    !Array.isArray(parsed.classification)
      ? (parsed.classification as Record<string, unknown>)
      : {};
  const currentTasks = Array.isArray(classification.tasks)
    ? classification.tasks.filter((item): item is string => typeof item === "string")
    : [];
  const desiredTasks = selectedTaskIds();
  const currentCaps =
    parsed.capabilities &&
    typeof parsed.capabilities === "object" &&
    !Array.isArray(parsed.capabilities)
      ? (parsed.capabilities as Record<string, boolean>)
      : {};
  const desiredCaps: Record<string, boolean> = {};
  for (const [key, value] of capValues) desiredCaps[key] = value === "true";
  const currentRelations = Array.isArray(parsed.relations)
    ? parsed.relations.filter(
        (item): item is Record<string, unknown> => item !== null && typeof item === "object",
      )
    : [];

  const beforeLines: string[] = [];
  const afterLines: string[] = [];
  beforeLines.push(
    `classification.tasks = [${currentTasks.map((task) => JSON.stringify(task)).join(", ")}]`,
  );
  afterLines.push(
    `classification.tasks = [${desiredTasks.map((task) => JSON.stringify(task)).join(", ")}]`,
  );
  const capKeys = unique([...Object.keys(currentCaps), ...Object.keys(desiredCaps)]).sort();
  for (const key of capKeys) {
    if (key in currentCaps) beforeLines.push(`capabilities.${key} = ${currentCaps[key]}`);
    if (key in desiredCaps) afterLines.push(`capabilities.${key} = ${desiredCaps[key]}`);
  }
  for (const relation of currentRelations) {
    const line = `relations: ${relationKey(relation)}`;
    beforeLines.push(line);
  }
  for (const relation of proposals) afterLines.push(`relations: ${relationKey(relation)}`);
  const diffLines = lineDiff(beforeLines.join("\n"), afterLines.join("\n"));
  diffPre.textContent = diffLines
    .map(
      (entry) =>
        `${entry.kind === "same" ? " " : entry.kind === "remove" ? "-" : "+"} ${entry.text}`,
    )
    .join("\n");
  diffOutput.hidden = false;

  affected.replaceChildren();
  const heading = document.createElement("p");
  heading.className = "small";
  heading.textContent = "Affected incoming views for the proposed relationships:";
  affected.append(heading);
  const list = document.createElement("ul");
  list.className = "link-list";
  const removed = currentRelations.filter(
    (relation) =>
      !proposals.some((proposal) => relationKey(relation) === relationKey({ ...proposal })),
  );
  for (const relation of proposals) {
    const li = document.createElement("li");
    const reverse = kindInfo(relation.kind).reverse;
    if (relation.entry) {
      const link = document.createElement("a");
      link.href = `/specs/${encodeURIComponent(relation.entry)}/`;
      link.textContent = `/specs/${relation.entry}/`;
      li.append(
        document.createTextNode("Adds incoming “"),
        document.createTextNode(reverse),
        document.createTextNode("” to "),
        link,
        document.createTextNode(
          ` from declaring release ${byId<HTMLInputElement>("connection-source-id")?.value || "<declaring-id>"}.`,
        ),
      );
    } else {
      li.textContent = `External target “${relation.target}” remains readable text; no catalog incoming view is affected.`;
    }
    list.append(li);
  }
  for (const relation of removed) {
    const li = document.createElement("li");
    li.textContent = `Would remove existing draft relation ${relationKey(relation)} if applied.`;
    list.append(li);
  }
  if (proposals.length === 0 && removed.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No relationship changes proposed yet.";
    list.append(li);
  }
  affected.append(list);
  if (discoveryFeedback)
    discoveryFeedback.textContent =
      "Discovery diff refreshed locally. The draft remains unchanged.";
}

byId<HTMLButtonElement>("discovery-diff-button")?.addEventListener("click", () => {
  void previewDiscoveryDiff();
});
byId<HTMLButtonElement>("discovery-copy-toml")?.addEventListener("click", () => {
  const text = discoveryToml();
  const pre = byId<HTMLElement>("relationship-snippet");
  copyText(text, discoveryFeedback, pre);
  if (!text && discoveryFeedback)
    discoveryFeedback.textContent =
      "No discovery, capability or relationship values are set; optional tables are omitted.";
});

// ----- Connection request builder -----
const connectionPreview = byId<HTMLTextAreaElement>("connection-preview");
const connectionFeedback = byId<HTMLElement>("connection-feedback");
const connectionIssue = byId<HTMLAnchorElement>("connection-issue");
const query = new URLSearchParams(window.location.search);

function refreshConnection(): void {
  const sourceId = byId<HTMLInputElement>("connection-source-id")?.value.trim() ?? "";
  const sourceVersion = byId<HTMLInputElement>("connection-source-version")?.value.trim() ?? "";
  const kind = byId<HTMLSelectElement>("connection-kind")?.value ?? "alternative";
  const target = byId<HTMLInputElement>("connection-target")?.value.trim() ?? "";
  const reason = byId<HTMLTextAreaElement>("connection-reason")?.value.trim() ?? "";
  const conditions = byId<HTMLTextAreaElement>("connection-conditions")?.value.trim() ?? "";
  const info = kindInfo(kind);
  const preview = [
    "AlgSpec connection request (local draft — not yet submitted)",
    "",
    `Declaring algorithm ID: ${sourceId || "Not provided"}`,
    `Exact source version: ${sourceVersion || "Not provided"}`,
    `Relationship kind: ${kind} (reverse label on target: ${info.reverse})`,
    `Proposed target: ${target || "Not provided"}`,
    "",
    "Reason and tradeoff:",
    reason || "Not provided",
    "",
    "Applicable conditions:",
    conditions || "Not provided",
    "",
    "Submission status: not submitted. Copy this request into the GitHub connection issue form or the announced email route.",
    "Only short public identifiers are placed in the issue URL; paste this body in the issue form. No published release file is edited.",
  ].join("\n");
  if (connectionPreview) connectionPreview.value = preview;
  if (connectionIssue) {
    const params = new URLSearchParams();
    params.set("template", "connection.yml");
    params.set(
      "title",
      `[connection] ${sourceId || "method"} ${kind} ${target || "target"}`.trim(),
    );
    if (sourceId) params.set("algorithm-id", sourceId);
    if (sourceVersion) params.set("version", sourceVersion);
    params.set("kind", kind);
    if (target) params.set("target", target);
    connectionIssue.href = `https://github.com/algspec/specs/issues/new?${params.toString()}`;
  }
}

const prefillSource = query.get("id") ?? "";
const prefillVersion = query.get("version") ?? "";
const prefillKind = query.get("kind") ?? "";
const sourceIdInput = byId<HTMLInputElement>("connection-source-id");
const sourceVersionInput = byId<HTMLInputElement>("connection-source-version");
const sourceKindSelect = byId<HTMLSelectElement>("connection-kind");
if (sourceIdInput && prefillSource) sourceIdInput.value = prefillSource;
if (sourceVersionInput && prefillVersion) sourceVersionInput.value = prefillVersion;
if (sourceKindSelect && prefillKind && context.kinds.some((item) => item.kind === prefillKind))
  sourceKindSelect.value = prefillKind;
const connectionTargetInput = byId<HTMLInputElement>("connection-target");
if (connectionTargetInput && query.get("target"))
  connectionTargetInput.value = query.get("target") ?? "";
for (const id of [
  "connection-source-id",
  "connection-source-version",
  "connection-kind",
  "connection-target",
  "connection-reason",
  "connection-conditions",
]) {
  byId(id)?.addEventListener("input", refreshConnection);
  byId(id)?.addEventListener("change", refreshConnection);
}
byId<HTMLButtonElement>("connection-refresh")?.addEventListener("click", () => {
  refreshConnection();
  if (connectionFeedback) connectionFeedback.textContent = "Connection request preview refreshed.";
});
byId<HTMLButtonElement>("connection-copy")?.addEventListener("click", () => {
  refreshConnection();
  copyText(connectionPreview?.value ?? "", connectionFeedback, connectionPreview);
});
connectionIssue?.addEventListener("click", () => {
  refreshConnection();
  if (connectionFeedback)
    connectionFeedback.textContent =
      "GitHub is opening in a new tab. This is not a completed submission: paste the previewed body into the issue form and submit it there. If the target method is external, explain the gap without editing published files.";
});

renderRelationshipResults();
renderRelationshipPreview();
previewSearchResult();
previewTasksAndCapabilities();
renderProposalList();
refreshConnection();

export {};
