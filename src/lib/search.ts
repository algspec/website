// Pure local-search normalization, ranking, match explanation and facet filtering shared by browser and build checks.
// Not responsible for loading the index, rendering results or reading URLs.
// Imported by the search page script, task views and pre-build homepage suggestion checks.
import type { SearchRecord } from "./types.ts";

export const FACET_KEYS = [
  "task",
  "domain",
  "technique",
  "execution",
  "property",
  "implementation",
  "status",
  "evidence",
] as const;

export type FacetKey = (typeof FACET_KEYS)[number];
export type SearchFilters = Record<FacetKey, string[]>;

export type MatchDetailKind =
  | "alias"
  | "title"
  | "id"
  | "task"
  | "task-phrase"
  | "problem-phrase"
  | "search-term"
  | "technique"
  | "domain"
  | "summary"
  | "application"
  | "selection-advice"
  | "assessment";

export interface MatchDetail {
  kind: MatchDetailKind;
  label: string;
  term: string;
  tokens: string[];
}

export interface MatchResult {
  record: SearchRecord;
  exactRank: number | null;
  matchedTokens: number;
  totalWeight: number;
  aliasReason: string | null;
  matchReason: string | null;
  matchDetails: MatchDetail[];
}

export interface SearchOutcome {
  query: string;
  tokens: string[];
  results: MatchResult[];
  partial: boolean;
}

export function emptyFilters(): SearchFilters {
  return {
    task: [],
    domain: [],
    technique: [],
    execution: [],
    property: [],
    implementation: [],
    status: [],
    evidence: [],
  };
}

export function normalizeSearchText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
}

function normalizeKey(value: string): string {
  return normalizeSearchText(value).replace(/[-_]+/gu, " ").replace(/\s+/gu, " ").trim();
}

export function tokenize(value: string): string[] {
  const normalized = normalizeSearchText(value);
  const coarse = normalized.replace(/[^\p{L}\p{N}+#-]+/gu, " ").trim();
  if (coarse.length === 0) return [];
  const tokens = new Set<string>();
  for (const word of coarse.split(/\s+/u)) {
    if (word.length === 0) continue;
    tokens.add(word);
    if (word.includes("-")) {
      for (const part of word.split("-")) {
        if (part.length > 0) tokens.add(part);
      }
    }
    const stripped = word.replace(/[+#]+$/u, "");
    if (stripped.length > 0) tokens.add(stripped);
  }
  return [...tokens];
}

function tokenSet(values: string[] | undefined): Set<string> {
  const result = new Set<string>();
  for (const value of values ?? []) {
    for (const token of tokenize(value)) result.add(token);
  }
  return result;
}

function fieldTokenSets(record: SearchRecord) {
  const fields = record.searchFields;
  return {
    title: tokenSet([fields.title]),
    alias: tokenSet(fields.aliases),
    tasks: tokenSet(fields.tasks),
    taskPhrases: tokenSet(fields.taskPhrases),
    problems: tokenSet(fields.problems),
    searchTerms: tokenSet(fields.searchTerms),
    techniques: tokenSet(fields.techniques),
    domains: tokenSet(fields.domains),
    summary: tokenSet([fields.summary]),
    applications: tokenSet(fields.applications),
    selectionAdvice: tokenSet([fields.selectionAdvice ?? ""]),
    assessment: tokenSet([fields.assessmentText ?? ""]),
  };
}

function exactRank(record: SearchRecord, query: string): number | null {
  const queryKey = normalizeKey(query);
  if (queryKey.length === 0) return null;
  if (queryKey === normalizeKey(record.id)) return 0;
  if (queryKey === normalizeKey(record.title)) return 1;
  if ((record.aliases ?? []).some((alias) => normalizeKey(alias) === queryKey)) return 2;
  return null;
}

function statusPriority(record: SearchRecord): number {
  if (record.effectiveStatus === "published") return 4;
  if (record.effectiveStatus === "reproduced") return 3;
  if (record.effectiveStatus === "reviewed") return 2;
  if (record.effectiveStatus === "draft") return 1;
  return 0;
}

function matchingOriginal(values: string[], tokens: string[]): string[] {
  const result: string[] = [];
  for (const value of values) {
    if (tokens.length === 0) continue;
    const valueTokens = tokenSet([value]);
    if (tokens.some((token) => valueTokens.has(token))) result.push(value);
  }
  return result;
}

function completeProblemPhrase(record: SearchRecord, query: string): string | null {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.split(" ").filter(Boolean).length < 2) return null;
  const candidates = [
    ...(record.searchFields.problems ?? []).map((term) => ({
      term,
      kind: "problem-phrase" as const,
    })),
    ...(record.searchFields.taskPhrases ?? []).map((term) => ({
      term,
      kind: "task-phrase" as const,
    })),
  ];
  for (const kind of ["problem-phrase", "task-phrase"] as const) {
    for (const candidate of candidates) {
      if (candidate.kind !== kind) continue;
      const normalizedPhrase = normalizeSearchText(candidate.term);
      if (normalizedPhrase.length === 0) continue;
      if (
        normalizedPhrase === normalizedQuery ||
        normalizedPhrase.includes(normalizedQuery) ||
        normalizedQuery.includes(normalizedPhrase)
      ) {
        return candidate.term;
      }
    }
  }
  return null;
}

const KIND_WEIGHTS: Array<{
  kind: MatchDetailKind;
  weight: number;
  label: string;
  values: (record: SearchRecord) => string[];
  set: (fields: ReturnType<typeof fieldTokenSets>) => Set<string>;
}> = [
  {
    kind: "title",
    weight: 8,
    label: "title",
    values: (record) => [record.searchFields.title ?? ""],
    set: (fields) => fields.title,
  },
  {
    kind: "alias",
    weight: 8,
    label: "alias",
    values: (record) => record.searchFields.aliases ?? [],
    set: (fields) => fields.alias,
  },
  {
    kind: "task",
    weight: 6,
    label: "task",
    values: (record) => record.searchFields.tasks ?? [],
    set: (fields) => fields.tasks,
  },
  {
    kind: "task-phrase",
    weight: 6,
    label: "task phrase or synonym",
    values: (record) => record.searchFields.taskPhrases ?? [],
    set: (fields) => fields.taskPhrases,
  },
  {
    kind: "problem-phrase",
    weight: 6,
    label: "problem phrase",
    values: (record) => record.searchFields.problems ?? [],
    set: (fields) => fields.problems,
  },
  {
    kind: "technique",
    weight: 5,
    label: "technique",
    values: (record) => record.searchFields.techniques ?? [],
    set: (fields) => fields.techniques,
  },
  {
    kind: "search-term",
    weight: 5,
    label: "search term",
    values: (record) => record.searchFields.searchTerms ?? [],
    set: (fields) => fields.searchTerms,
  },
  {
    kind: "domain",
    weight: 3,
    label: "domain",
    values: (record) => record.searchFields.domains ?? [],
    set: (fields) => fields.domains,
  },
  {
    kind: "summary",
    weight: 3,
    label: "summary",
    values: (record) => [record.searchFields.summary ?? ""],
    set: (fields) => fields.summary,
  },
  {
    kind: "application",
    weight: 3,
    label: "application",
    values: (record) => record.searchFields.applications ?? [],
    set: (fields) => fields.applications,
  },
  {
    kind: "selection-advice",
    weight: 1,
    label: "selection advice",
    values: (record) => [record.searchFields.selectionAdvice ?? ""],
    set: (fields) => fields.selectionAdvice,
  },
  {
    kind: "assessment",
    weight: 1,
    label: "assessment text",
    values: (record) => [record.searchFields.assessmentText ?? ""],
    set: (fields) => fields.assessment,
  },
];

function scoreRecord(record: SearchRecord, tokens: string[], query: string): MatchResult {
  const fields = fieldTokenSets(record);
  const tokenWeights = new Map<
    string,
    { weight: number; kind: MatchDetailKind; values: string[] }
  >();
  let matchedTokens = 0;
  let totalWeight = 0;
  for (const token of tokens) {
    let matched = false;
    for (const definition of KIND_WEIGHTS) {
      if (!definition.set(fields).has(token)) continue;
      matched = true;
      const current = tokenWeights.get(token);
      if (!current || definition.weight > current.weight) {
        tokenWeights.set(token, {
          weight: definition.weight,
          kind: definition.kind,
          values: matchingOriginal(definition.values(record), [token]),
        });
      }
      break;
    }
    if (matched) matchedTokens += 1;
  }
  for (const entry of tokenWeights.values()) totalWeight += entry.weight;

  const problemPhrase = completeProblemPhrase(record, query);
  if (problemPhrase) totalWeight += 12;
  const phraseKind: MatchDetailKind = (record.searchFields.problems ?? []).some(
    (phrase) => normalizeSearchText(phrase) === normalizeSearchText(problemPhrase ?? ""),
  )
    ? "problem-phrase"
    : "task-phrase";

  const matchDetails: MatchDetail[] = [];
  if (problemPhrase) {
    matchDetails.push({
      kind: phraseKind,
      label: phraseKind === "problem-phrase" ? "problem phrase" : "task phrase or synonym",
      term: problemPhrase,
      tokens: tokens.filter((token) => tokenSet([problemPhrase]).has(token)),
    });
  }
  for (const definition of KIND_WEIGHTS) {
    const matchedTokensForKind = [...tokenWeights.entries()]
      .filter(([, value]) => value.kind === definition.kind)
      .map(([token]) => token)
      .filter((token) => definition.set(fields).has(token));
    if (matchedTokensForKind.length === 0) continue;
    const originalValues = matchingOriginal(definition.values(record), matchedTokensForKind);
    for (const term of originalValues.slice(0, 2)) {
      if (
        (definition.kind === "problem-phrase" || definition.kind === "task-phrase") &&
        problemPhrase &&
        term === problemPhrase
      ) {
        continue;
      }
      matchDetails.push({
        kind: definition.kind,
        label: definition.label,
        term,
        tokens: matchedTokensForKind,
      });
    }
  }

  const exact = exactRank(record, query);
  const aliasExact =
    exact === 2
      ? ((record.aliases ?? []).find((alias) => normalizeKey(alias) === normalizeKey(query)) ??
        null)
      : null;
  if (exact === 0) {
    matchDetails.unshift({ kind: "id", label: "algorithm ID", term: record.id, tokens });
  } else if (exact === 1) {
    matchDetails.unshift({
      kind: "title",
      label: "title",
      term: record.searchFields.title ?? record.title,
      tokens,
    });
  } else if (aliasExact !== null) {
    matchDetails.unshift({ kind: "alias", label: "alias", term: aliasExact, tokens });
  }
  const aliasDetail = matchDetails.find((detail) => detail.kind === "alias");
  const aliasReason =
    aliasExact !== null
      ? `Matched alias “${aliasExact}”`
      : aliasDetail
        ? `Matched alias “${aliasDetail.term}”`
        : null;
  const matchReason =
    matchDetails.length === 0
      ? null
      : matchDetails
          .slice(0, 2)
          .map((detail) => `Matched ${detail.label} “${detail.term}”`)
          .join("; ");
  return {
    record,
    exactRank: exact,
    matchedTokens,
    totalWeight,
    aliasReason,
    matchReason,
    matchDetails,
  };
}

function compareMatches(left: MatchResult, right: MatchResult): number {
  if (left.exactRank !== null || right.exactRank !== null) {
    const leftRank = left.exactRank ?? Number.MAX_SAFE_INTEGER;
    const rightRank = right.exactRank ?? Number.MAX_SAFE_INTEGER;
    if (leftRank !== rightRank) return leftRank - rightRank;
  }
  if (left.matchedTokens !== right.matchedTokens) return right.matchedTokens - left.matchedTokens;
  if (left.totalWeight !== right.totalWeight) return right.totalWeight - left.totalWeight;
  const statusDifference = statusPriority(right.record) - statusPriority(left.record);
  if (statusDifference !== 0) return statusDifference;
  return left.record.id < right.record.id ? -1 : left.record.id > right.record.id ? 1 : 0;
}

export function recordPassesFilters(record: SearchRecord, filters: SearchFilters): boolean {
  const checks: Array<[string[], string[]]> = [
    [filters.task, [...(record.tasks ?? []), ...(record.resolvedTasks ?? [])]],
    [filters.domain, record.domains],
    [filters.technique, record.techniques],
    [filters.execution, record.execution],
    [filters.property, record.properties],
    [filters.implementation, [record.implementation]],
    [filters.status, [record.reviewStatus]],
    [filters.evidence, [record.evidenceBasis]],
  ];
  return checks.every(
    ([selected, available]) =>
      selected.length === 0 || selected.some((value) => available.includes(value)),
  );
}

export function searchRecords(
  records: SearchRecord[],
  query: string,
  filters: SearchFilters,
): SearchOutcome {
  const normalizedQuery = normalizeSearchText(query);
  const tokens = [...new Set(tokenize(query))];
  const filtered = records.filter((record) => recordPassesFilters(record, filters));
  if (normalizedQuery.length === 0) {
    const alphabetical = filtered
      .map((record) => scoreRecord(record, [], ""))
      .sort(
        (left, right) =>
          left.record.title.localeCompare(right.record.title, "en") ||
          left.record.id.localeCompare(right.record.id, "en"),
      );
    return { query, tokens, results: alphabetical, partial: false };
  }
  const scored = filtered.map((record) => scoreRecord(record, tokens, query));
  const exact = scored.filter((item) => item.exactRank !== null).sort(compareMatches);
  const complete = scored
    .filter((item) => item.exactRank === null && item.matchedTokens === tokens.length)
    .sort(compareMatches);
  const fullResults = [...exact, ...complete];
  if (fullResults.length > 0) return { query, tokens, results: fullResults, partial: false };
  const partial = scored.filter((item) => item.matchedTokens > 0).sort(compareMatches);
  return { query, tokens, results: partial, partial: partial.length > 0 };
}

export function activeFilterCount(filters: SearchFilters): number {
  return FACET_KEYS.reduce((total, key) => total + filters[key].length, 0);
}

export function facetOptions(records: SearchRecord[]): Record<FacetKey, string[]> {
  const build = (values: string[]): string[] =>
    [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "en"));
  return {
    task: build(records.flatMap((record) => record.tasks)),
    domain: build(records.flatMap((record) => record.domains)),
    technique: build(records.flatMap((record) => record.techniques)),
    execution: build(records.flatMap((record) => record.execution)),
    property: build(records.flatMap((record) => record.properties)),
    implementation: build(records.map((record) => record.implementation)),
    status: build(records.map((record) => record.reviewStatus)),
    evidence: build(records.map((record) => record.evidenceBasis)),
  };
}

export function recordsToIndex(records: SearchRecord[]): string {
  return JSON.stringify({
    schemaVersion: 2,
    records,
  });
}
