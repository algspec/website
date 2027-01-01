// Shared capability-state, comparison-record and comparison-context helpers for browser and Worker views.
// Not responsible for validation, catalog selection or rendering DOM.
// Used by scripts/prepare-specs.ts, scripts/verify-build.ts and the compare page script.
import type {
  CapabilityState,
  Notice,
  Snapshot,
  SnapshotRelease,
  SpecDocument,
  TaxonomyTermItem,
} from "./types.ts";

export interface ComparisonColumnRelease {
  id: string;
  version: string;
  format: string;
  formatUrl: string;
  status: string;
  effectiveStatus: string;
  updated: string;
  license: string;
  notices: Notice[];
  releasePagePath: string;
  tomlPath: string;
  canonicalUrl: string;
  bytes: number;
  sha256: string;
  resolvedTasks: string[];
  document: SpecDocument;
}

export interface ComparisonContext {
  snapshot: string;
  taskSynonyms: Record<string, string>;
  catalog: Array<{
    id: string;
    recommendedVersion: string | null;
    previewVersion: string | null;
  }>;
  taxonomy: {
    terms: TaxonomyTermItem[];
    capabilities: TaxonomyTermItem[];
  };
  taskLabels?: Record<string, string>;
  taskPages?: Record<string, string>;
}

export interface ComparisonColumn {
  id: string;
  title: string;
  page: string;
  recommendedVersion: string | null;
  previewVersion: string | null;
  release: ComparisonColumnRelease | null;
  unavailableReason?: string;
  capabilityStates: Record<string, Record<string, CapabilityState>>;
}

export interface ComparisonRecord {
  snapshot: string;
  id: string;
  title: string;
  page: string;
  column: ComparisonColumn;
}

export interface ComparisonManifest {
  schema: string;
  snapshot: string;
  methods: string[];
  taskLabels: Record<string, string>;
  taskPages: Record<string, string>;
  capabilities: Record<string, { label: string; definition: string; tasks: string[] }>;
}

export function capabilityStateFor(
  capabilities: Record<string, boolean> | undefined,
  definition: TaxonomyTermItem | undefined,
  taskId: string,
  resolvedTasks: string[],
): CapabilityState {
  if (!definition || !resolvedTasks.includes(taskId) || !(definition.tasks ?? []).includes(taskId))
    return "inapplicable";
  const value = capabilities?.[definition.key];
  if (value === true) return "yes";
  if (value === false) return "no";
  return "unknown";
}

export function capabilityMatches(
  state: CapabilityState,
  filter: "" | "true" | "false" | "unknown",
): boolean {
  if (filter === "") return true;
  if (filter === "true") return state === "yes";
  if (filter === "false") return state === "no";
  if (filter === "unknown") return state === "unknown";
  return false;
}

export function stateLabel(state: CapabilityState): string {
  if (state === "yes") return "Yes";
  if (state === "no") return "No";
  if (state === "unknown") return "Unknown";
  return "Inapplicable";
}

export function buildCapabilityStates(
  capabilityDefinitions: TaxonomyTermItem[],
  resolvedTasks: string[],
  capabilities: Record<string, boolean> | undefined,
): Record<string, Record<string, CapabilityState>> {
  const result: Record<string, Record<string, CapabilityState>> = {};
  for (const task of resolvedTasks) {
    const row: Record<string, CapabilityState> = {};
    for (const definition of capabilityDefinitions) {
      if (!(definition.tasks ?? []).includes(task)) continue;
      row[definition.key] = capabilityStateFor(capabilities, definition, task, resolvedTasks);
    }
    result[task] = row;
  }
  return result;
}

function releaseColumn(release: SnapshotRelease): ComparisonColumnRelease {
  return {
    id: release.id,
    version: release.version,
    format: release.format,
    formatUrl: release.formatUrl,
    status: release.status,
    effectiveStatus: release.effectiveStatus,
    updated: release.updated,
    license: release.license,
    notices: release.notices,
    releasePagePath: release.releasePagePath,
    tomlPath: release.tomlPath,
    canonicalUrl: release.canonicalUrl,
    bytes: release.bytes,
    sha256: release.sha256,
    resolvedTasks: release.resolvedTasks,
    document: release.document,
  };
}

function compareVersionStrings(left: string, right: string): number {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function buildCurrentColumn(snapshot: Snapshot, id: string): ComparisonColumn {
  const catalog = snapshot.catalog.find((record) => record.id === id) ?? null;
  const recommended =
    catalog?.recommendedVersion != null
      ? (snapshot.releases.find(
          (release) => release.id === id && release.version === catalog.recommendedVersion,
        ) ?? null)
      : null;
  const latestRelease = snapshot.releases
    .filter((release) => release.id === id)
    .sort((left, right) => compareVersionStrings(left.version, right.version))
    .pop();
  const title = recommended?.title ?? latestRelease?.title ?? id;
  if (!recommended) {
    return {
      id,
      title,
      page: `/specs/${id}/`,
      recommendedVersion: catalog?.recommendedVersion ?? null,
      previewVersion: catalog?.previewVersion ?? null,
      release: null,
      unavailableReason: catalog
        ? "No current recommendation is selected. A draft preview is never substituted in a current comparison."
        : "No catalog record or current recommendation exists for this method.",
      capabilityStates: {},
    };
  }
  return {
    id,
    title: recommended.title,
    page: `/specs/${id}/`,
    recommendedVersion: catalog?.recommendedVersion ?? null,
    previewVersion: catalog?.previewVersion ?? null,
    release: releaseColumn(recommended),
    capabilityStates: buildCapabilityStates(
      snapshot.taxonomy.capabilities,
      recommended.resolvedTasks,
      recommended.document.capabilities,
    ),
  };
}

export function buildComparisonRecord(snapshot: Snapshot, id: string): ComparisonRecord {
  const column = buildCurrentColumn(snapshot, id);
  return {
    snapshot: snapshot.snapshot,
    id,
    title: column.title,
    page: column.page,
    column,
  };
}

export function comparisonMethodIds(snapshot: Snapshot): string[] {
  return [
    ...new Set([
      ...snapshot.catalog.map((record) => record.id),
      ...snapshot.releases.map((r) => r.id),
    ]),
  ].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

export function buildComparisonManifest(snapshot: Snapshot): ComparisonManifest {
  const taskLabels: Record<string, string> = {};
  const taskPages: Record<string, string> = {};
  for (const task of snapshot.tasks) {
    taskLabels[task.id] = task.label;
    taskPages[task.id] = `/tasks/${task.id}/`;
  }
  const capabilities: ComparisonManifest["capabilities"] = {};
  for (const item of snapshot.taxonomy.capabilities) {
    capabilities[item.key] = {
      label: item.label,
      definition: item.definition,
      tasks: item.tasks ?? [],
    };
  }
  return {
    schema: snapshot.discoverySchema,
    snapshot: snapshot.snapshot,
    methods: comparisonMethodIds(snapshot),
    taskLabels,
    taskPages,
    capabilities,
  };
}

export interface ReleaseApiLike {
  snapshot?: string;
  release: {
    id: string;
    version: string;
    format: string;
    formatUrl: string;
    status: string;
    effectiveStatus: string;
    updated?: string;
    date?: string;
    license: string;
    canonicalUrl: string;
    pagePath?: string;
    releasePagePath?: string;
    exactDownloadPath?: string;
    tomlPath?: string;
    bytes: number;
    sha256: string;
    resolvedTasks?: string[];
  };
  site: {
    notices: Notice[];
  };
  document: SpecDocument;
}

export function buildExactColumn(
  context: ComparisonContext,
  api: ReleaseApiLike,
): ComparisonColumn {
  const release = api.release;
  const resolvedTasks = release.resolvedTasks ?? [
    ...new Set(
      (api.document.classification.tasks ?? []).map((task) => context.taskSynonyms[task] ?? task),
    ),
  ];
  const catalog = context.catalog.find((record) => record.id === release.id) ?? null;
  return {
    id: release.id,
    title: api.document.spec.title,
    page: `/specs/${release.id}/`,
    recommendedVersion: catalog?.recommendedVersion ?? null,
    previewVersion: catalog?.previewVersion ?? null,
    release: {
      id: release.id,
      version: release.version,
      format: release.format,
      formatUrl: release.formatUrl,
      status: release.status,
      effectiveStatus: release.effectiveStatus,
      updated: release.updated ?? release.date ?? "",
      license: release.license,
      notices: api.site.notices,
      releasePagePath:
        release.releasePagePath ?? release.pagePath ?? `/specs/${release.id}/${release.version}/`,
      tomlPath:
        release.tomlPath ??
        release.exactDownloadPath ??
        `/specs/${release.id}-${release.version}.toml`,
      canonicalUrl: release.canonicalUrl,
      bytes: release.bytes,
      sha256: release.sha256,
      resolvedTasks,
      document: api.document,
    },
    capabilityStates: buildCapabilityStates(
      context.taxonomy.capabilities,
      resolvedTasks,
      api.document.capabilities,
    ),
  };
}

export interface ComparisonTaskGroup {
  taskId: string;
  label: string;
  page: string;
  capabilities: Array<{
    key: string;
    label: string;
    definition: string;
    anchor: string;
    states: Record<string, CapabilityState | "unavailable">;
  }>;
}

export function comparisonTaskGroups(
  columns: ComparisonColumn[],
  taxonomy: { terms: TaxonomyTermItem[]; capabilities: TaxonomyTermItem[] },
  taskLabels: Record<string, string> = {},
  taskPages: Record<string, string> = {},
): ComparisonTaskGroup[] {
  const taskIds = new Set<string>();
  for (const column of columns) {
    for (const task of column.release?.resolvedTasks ?? []) taskIds.add(task);
  }
  return [...taskIds]
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
    .map((taskId) => {
      const term = taxonomy.terms.find((item) => item.dimension === "task" && item.key === taskId);
      const capabilities = taxonomy.capabilities
        .filter((item) => (item.tasks ?? []).includes(taskId))
        .sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0))
        .map((item) => ({
          key: item.key,
          label: item.label,
          definition: item.definition,
          anchor: `/capabilities/latest/#capability-${item.key}`,
          states: Object.fromEntries(
            columns.map((column) => {
              if (!column.release) return [column.id, "unavailable" as const];
              const solved = column.release.resolvedTasks.includes(taskId);
              const state =
                column.capabilityStates[taskId]?.[item.key] ??
                (solved ? "unknown" : "inapplicable");
              return [column.id, state];
            }),
          ),
        }));
      return {
        taskId,
        label: taskLabels[taskId] ?? term?.label ?? taskId,
        page: taskPages[taskId] ?? `/tasks/${taskId}/`,
        capabilities,
      };
    });
}

export function capabilityDefinitions(snapshot: Snapshot): Record<string, TaxonomyTermItem> {
  return Object.fromEntries(snapshot.taxonomy.capabilities.map((item) => [item.key, item]));
}

export function reverseLabel(kind: string): string {
  const labels: Record<string, string> = {
    alternative: "Alternative",
    "variant-of": "Has variant",
    supersedes: "Superseded by",
    "superseded-by": "Supersedes",
    "component-of": "Has component",
    uses: "Used by",
    complements: "Complements",
    "derived-from": "Basis for",
    "specialization-of": "Generalization of",
    "generalization-of": "Specialization of",
    "compared-with": "Compared with",
    "inspired-by": "Inspired",
  };
  return labels[kind] ?? kind;
}

export function relationKindLabel(kind: string): string {
  const labels: Record<string, string> = {
    "superseded-by": "Superseded by",
    "variant-of": "Variant of",
    "component-of": "Component of",
    "derived-from": "Derived from",
    "specialization-of": "Specialization of",
    "generalization-of": "Generalization of",
    "compared-with": "Compared with",
    "inspired-by": "Inspired by",
  };
  return labels[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1);
}

export interface CapabilityFilterParse {
  filters: Record<string, Array<"true" | "false" | "unknown">>;
  malformed: Array<{ key: string; value: string }>;
  stale: string[];
}

export function parseCapabilityFilters(
  params: URLSearchParams,
  allowedKeys: string[],
): CapabilityFilterParse {
  const allowed = new Set(allowedKeys);
  const filters: CapabilityFilterParse["filters"] = {};
  const malformed: CapabilityFilterParse["malformed"] = [];
  const stale = new Set<string>();
  for (const [name, rawValue] of params.entries()) {
    if (!name.startsWith("cap.")) continue;
    const key = name.slice(4);
    if (!allowed.has(key)) {
      stale.add(key);
      continue;
    }
    const values = rawValue
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (values.length === 0) {
      malformed.push({ key, value: rawValue });
      continue;
    }
    for (const value of values) {
      if (value !== "true" && value !== "false" && value !== "unknown") {
        malformed.push({ key, value });
        continue;
      }
      if (!filters[key]) filters[key] = [];
      if (!filters[key].includes(value)) filters[key].push(value);
    }
  }
  return { filters, malformed, stale: [...stale].sort() };
}

export function capabilityFilterParams(
  filters: Record<string, Array<"true" | "false" | "unknown">>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of Object.keys(filters).sort()) {
    for (const value of filters[key] ?? []) params.append(`cap.${key}`, value);
  }
  return params;
}
