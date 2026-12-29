// Pure local-search normalization, ranking and facet filtering shared by the browser and build checks.
// Not responsible for loading the index, rendering results or reading URLs.
// Imported by the search page script and by pre-build homepage suggestion checks.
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

export interface MatchResult {
  record: SearchRecord;
  exactRank: number | null;
  matchedTokens: number;
  totalWeight: number;
  aliasReason: string | null;
  matchReason: string | null;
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

function tokenSet(values: string[]): Set<string> {
  const result = new Set<string>();
  for (const value of values) {
    for (const token of tokenize(value)) result.add(token);
  }
  return result;
}

function fieldTokenSets(record: SearchRecord) {
  const fields = record.searchFields;
  return {
    strong: tokenSet([fields.title, ...fields.aliases]),
    title: tokenSet([fields.title]),
    alias: tokenSet(fields.aliases),
    taskTechnique: tokenSet([...fields.tasks, ...fields.techniques]),
    domainSummary: tokenSet([...fields.domains, fields.summary]),
    application: tokenSet(fields.applications),
  };
}

function exactRank(record: SearchRecord, query: string): number | null {
  const queryKey = normalizeKey(query);
  if (queryKey.length === 0) return null;
  if (queryKey === normalizeKey(record.id)) return 0;
  if (queryKey === normalizeKey(record.title)) return 1;
  if (record.aliases.some((alias) => normalizeKey(alias) === queryKey)) return 2;
  return null;
}

function statusPriority(record: SearchRecord): number {
  if (record.effectiveStatus === "reproduced") return 3;
  if (record.effectiveStatus === "reviewed") return 2;
  if (record.effectiveStatus === "draft") return 1;
  return 0;
}

function aliasReasonFor(
  tokens: string[],
  fields: ReturnType<typeof fieldTokenSets>,
): string | null {
  if (tokens.length === 0) return null;
  const matchingAlias = fields.alias;
  const title = fields.title;
  const aliasOnlyTokens = tokens.filter((token) => matchingAlias.has(token) && !title.has(token));
  if (aliasOnlyTokens.length === 0) return null;
  return aliasOnlyTokens.join(", ");
}

function scoreRecord(record: SearchRecord, tokens: string[], query: string): MatchResult {
  const fields = fieldTokenSets(record);
  let matchedTokens = 0;
  let totalWeight = 0;
  for (const token of tokens) {
    if (fields.strong.has(token)) {
      matchedTokens += 1;
      totalWeight += 8;
    } else if (fields.taskTechnique.has(token)) {
      matchedTokens += 1;
      totalWeight += 5;
    } else if (fields.domainSummary.has(token)) {
      matchedTokens += 1;
      totalWeight += 3;
    } else if (fields.application.has(token)) {
      matchedTokens += 1;
      totalWeight += 1;
    }
  }
  const exact = exactRank(record, query);
  const aliasTokens = aliasReasonFor(tokens, fields);
  const aliasReason =
    exact === 2
      ? `Matched alias “${record.aliases.find((alias) => normalizeKey(alias) === normalizeKey(query)) ?? ""}”`
      : aliasTokens === null
        ? null
        : `Matched alias terms: ${aliasTokens}`;
  return {
    record,
    exactRank: exact,
    matchedTokens,
    totalWeight,
    aliasReason,
    matchReason: aliasReason,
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
  return left.record.id.localeCompare(right.record.id, "en");
}

export function recordPassesFilters(record: SearchRecord, filters: SearchFilters): boolean {
  const checks: Array<[string[], string[]]> = [
    [filters.task, record.tasks],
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
    schemaVersion: 1,
    records,
  });
}
