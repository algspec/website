// Pins pure search ranking, filtering, derivation and homepage-fixture behavior used by build and browser code.
// Not responsible for browser rendering, Node.js validation or host HTTP rules.
// Run by vitest after prepare:specs has produced the snapshot.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCasesJsonl,
  buildCatalogApi,
  buildHeaders,
  buildSearchRecords,
  buildWorkerScript,
  headerRuleCount,
  HEADER_RULE_LIMIT,
  requiresWorker,
} from "../../src/lib/derive.ts";
import { validateHomeDemo, slidingArgmax } from "../../src/lib/home-demo.ts";
import {
  emptyFilters,
  facetOptions,
  normalizeSearchText,
  recordPassesFilters,
  searchRecords,
  tokenize,
} from "../../src/lib/search.ts";
import {
  buildAgentContext,
  EDITOR_INSTRUCTION,
  SHORT_OMISSIONS,
} from "../../src/lib/agent-context.ts";
import { FORMAT_SECTIONS, fieldAnchor } from "../../src/data/format-1.1.ts";
import type { SearchRecord, Snapshot, SnapshotRelease } from "../../src/lib/types.ts";

const snapshot = JSON.parse(
  readFileSync(join(process.cwd(), "build", "snapshot", "snapshot.json"), "utf8"),
) as Snapshot;

function searchRecord(overrides: Partial<SearchRecord> & { id: string }): SearchRecord {
  const base: SearchRecord = {
    id: overrides.id,
    title: overrides.id,
    aliases: [],
    version: "1.0.0",
    selected: true,
    recommendation: "preview",
    status: "draft",
    effectiveStatus: "draft",
    evidenceBasis: "unreviewed",
    kind: "algorithm",
    summary: "",
    problem: "",
    condition: "",
    drawback: "",
    domains: [],
    tasks: [],
    resolvedTasks: [],
    taskLabels: [],
    taskPhrases: [],
    techniques: [],
    execution: ["serial"],
    properties: ["deterministic"],
    implementation: "moderate",
    reviewStatus: "draft",
    updated: "2026-12-28",
    pagePath: `/specs/${overrides.id}/1.0.0/`,
    releasePagePath: `/specs/${overrides.id}/1.0.0/`,
    tomlPath: `/specs/${overrides.id}-1.0.0.toml`,
    aliasPath: `/specs/${overrides.id}.toml`,
    license: "CC0-1.0",
    supersession: "unknown",
    discoveryProblems: [],
    searchTerms: [],
    commonApplications: [],
    selectionAdvice: "",
    assessmentText: "",
    capabilities: {},
    searchFields: {
      title: overrides.id,
      aliases: [],
      tasks: [],
      taskPhrases: [],
      problems: [],
      searchTerms: [],
      techniques: [],
      domains: [],
      summary: "",
      applications: [],
      selectionAdvice: "",
      assessmentText: "",
    },
  };
  return { ...base, ...overrides };
}

describe("search normalization and ranking", () => {
  it("normalizes NFKC, lowercase and whitespace and keeps original display values", () => {
    expect(normalizeSearchText("  Ｂ＋  Tree\tFilter  ")).toBe("b+ tree filter");
    const tokens = tokenize("Sliding-Argmax deque B+ tree");
    expect(tokens).toContain("sliding-argmax");
    expect(tokens).toContain("sliding");
    expect(tokens).toContain("argmax");
    expect(tokens).toContain("b+");
    expect(tokens).toContain("b");
  });

  it("ranks exact ID before exact title before exact alias", () => {
    const records = [
      searchRecord({
        id: "zzz-alias",
        title: "Other",
        aliases: ["special term"],
        searchFields: {
          title: "Other",
          aliases: ["special term"],
          tasks: [],
          techniques: [],
          domains: [],
          summary: "",
          applications: [],
        },
      }),
      searchRecord({
        id: "special-term",
        title: "Something else",
        aliases: [],
        searchFields: {
          title: "Something else",
          aliases: [],
          tasks: [],
          techniques: [],
          domains: [],
          summary: "",
          applications: [],
        },
      }),
      searchRecord({
        id: "alpha",
        title: "Special Term",
        aliases: [],
        searchFields: {
          title: "Special Term",
          aliases: [],
          tasks: [],
          techniques: [],
          domains: [],
          summary: "",
          applications: [],
        },
      }),
    ];
    const outcome = searchRecords(records, "special term", emptyFilters());
    expect(outcome.results.map((item) => item.record.id)).toEqual([
      "special-term",
      "alpha",
      "zzz-alias",
    ]);
    expect(outcome.results[2]?.aliasReason).toContain("Matched alias");
    expect(outcome.partial).toBe(false);
  });

  it("prefers more matched tokens before total weight and breaks ties by evidence status then ID", () => {
    const records = [
      searchRecord({
        id: "b-stable",
        searchFields: {
          title: "alpha beta",
          aliases: [],
          tasks: [],
          techniques: [],
          domains: [],
          summary: "",
          applications: [],
        },
      }),
      searchRecord({
        id: "a-reviewed",
        effectiveStatus: "reviewed",
        reviewStatus: "reviewed",
        searchFields: {
          title: "alpha beta",
          aliases: [],
          tasks: [],
          techniques: [],
          domains: [],
          summary: "",
          applications: [],
        },
      }),
      searchRecord({
        id: "c-single",
        searchFields: {
          title: "gamma alpha beta delta",
          aliases: [],
          tasks: [],
          techniques: [],
          domains: [],
          summary: "",
          applications: [],
        },
      }),
    ];
    const outcome = searchRecords(records, "alpha beta", emptyFilters());
    expect(outcome.results[0]?.record.id).toBe("a-reviewed");
    expect(outcome.results[1]?.record.id).toBe("b-stable");
  });

  it("requires all query tokens initially and returns clearly labeled partial matches when none qualify", () => {
    const records = [
      searchRecord({
        id: "window",
        title: "Sliding window maximum",
        searchFields: {
          title: "Sliding window maximum",
          aliases: [],
          tasks: [],
          techniques: [],
          domains: [],
          summary: "",
          applications: ["track moving peaks"],
        },
      }),
    ];
    const complete = searchRecords(records, "sliding window", emptyFilters());
    expect(complete.partial).toBe(false);
    expect(complete.results).toHaveLength(1);
    const partial = searchRecords(records, "track first window", emptyFilters());
    expect(partial.partial).toBe(true);
    expect(partial.results.map((item) => item.record.id)).toEqual(["window"]);
  });

  it("combines values within a facet with OR and different facets with AND; missing optional values never satisfy a filter", () => {
    const records = [
      searchRecord({
        id: "a",
        tasks: ["approximate-membership"],
        domains: ["databases"],
        implementation: "moderate",
        searchFields: {
          title: "a",
          aliases: [],
          tasks: ["approximate-membership"],
          techniques: [],
          domains: ["databases"],
          summary: "",
          applications: [],
        },
      }),
      searchRecord({
        id: "b",
        tasks: ["selection"],
        domains: ["databases"],
        implementation: "easy",
        searchFields: {
          title: "b",
          aliases: [],
          tasks: ["selection"],
          techniques: [],
          domains: ["databases"],
          summary: "",
          applications: [],
        },
      }),
      searchRecord({
        id: "c",
        tasks: ["approximate-membership"],
        domains: ["analytics"],
        implementation: "moderate",
        searchFields: {
          title: "c",
          aliases: [],
          tasks: ["approximate-membership"],
          techniques: [],
          domains: ["analytics"],
          summary: "",
          applications: [],
        },
      }),
    ];
    const filters = emptyFilters();
    filters.task = ["approximate-membership", "selection"];
    filters.domain = ["databases"];
    expect(
      records.filter((record) => recordPassesFilters(record, filters)).map((record) => record.id),
    ).toEqual(["a", "b"]);
    filters.implementation = ["hard"];
    expect(records.filter((record) => recordPassesFilters(record, filters))).toHaveLength(0);
    filters.implementation = [];
    filters.technique = ["hashing"];
    expect(records.filter((record) => recordPassesFilters(record, filters))).toHaveLength(0);
  });
});

describe("derived data and catalogue policy", () => {
  const records = buildSearchRecords(snapshot);

  it("builds one search record per catalog ID and includes discovery records with no selected release", () => {
    expect(records).toHaveLength(snapshot.catalog.length);
    const modified: Snapshot = {
      ...snapshot,
      catalog: snapshot.catalog.map((record, index) =>
        index === 0
          ? {
              ...record,
              recommendedVersion: null,
              previewVersion: null,
              selectedVersion: null,
              recommendation: "none",
            }
          : record,
      ),
    };
    const withDiscovery = buildSearchRecords(modified);
    const discovery = withDiscovery.find((record) => record.id === modified.catalog[0]?.id);
    expect(discovery?.selected).toBe(false);
    expect(discovery?.releasePagePath).toBeNull();
    expect(discovery?.tomlPath).toBeNull();
    expect(discovery?.pagePath).toBe(`/specs/${modified.catalog[0]?.id}/`);
    const facets = facetOptions(records);
    expect(facets.implementation).toContain("moderate");
    expect(facets.evidence).toContain("ai-tested");
  });

  it("exposes a rolling download link only for a recommended version", () => {
    const modified: Snapshot = {
      ...snapshot,
      catalog: snapshot.catalog.map((record, index) =>
        index === 0
          ? {
              ...record,
              recommendedVersion: record.selectedVersion,
              previewVersion: null,
              recommendation: "recommended",
            }
          : record,
      ),
    };
    const catalog = buildCatalogApi(modified, "test-website-sha") as {
      entries: Array<{
        id: string;
        releases: Array<{ version: string; rollingDownloadPath?: string }>;
      }>;
    };
    const entry = catalog.entries.find((item) => item.id === modified.catalog[0]?.id);
    const recommended = entry?.releases.find(
      (release) => release.version === modified.catalog[0]?.selectedVersion,
    );
    expect(recommended?.rollingDownloadPath).toBe(modified.catalog[0]?.aliasPath);
    for (const release of entry?.releases ?? []) {
      if (release.version !== modified.catalog[0]?.selectedVersion)
        expect(release.rollingDownloadPath).toBeUndefined();
    }
  });

  it("uses one generated Pages Worker for all TOML routes, task synonyms and current comparisons", () => {
    const headers = buildHeaders(snapshot);
    expect(requiresWorker(snapshot)).toBe(true);
    expect(headers.ruleCount).toBe(1);
    expect(headers.content).not.toContain(".toml");
    expect(headerRuleCount(snapshot)).toBe(1);
    expect(HEADER_RULE_LIMIT).toBe(100);
    const worker = buildWorkerScript(snapshot, {});
    expect(worker).toContain("/compare/");
    expect(worker).toContain("No current recommendation exists for this algorithm.");
    expect(worker).toContain("/data/v1/compare/");
    expect(worker).toContain("/agents/");
    expect(worker).toContain(snapshot.snapshot);
  });

  it("uses one exact-lookup Worker with 302 no-store aliases and immutable pinned files whenever a recommendation exists or static rules overflow", () => {
    const modified: Snapshot = {
      ...snapshot,
      catalog: snapshot.catalog.map((record) => ({
        ...record,
        recommendedVersion: record.selectedVersion,
        recommendation: "recommended",
        aliasTarget: record.selectedVersion
          ? `/specs/${record.id}-${record.selectedVersion}.toml`
          : null,
      })),
    };
    expect(requiresWorker(modified)).toBe(true);
    const headers = buildHeaders(modified, true);
    expect(headers.ruleCount).toBe(1);
    expect(headers.content).not.toContain("/specs/sliding-argmax-deque-1.0.1.toml");
    const worker = buildWorkerScript(modified, {});
    for (const record of modified.catalog) {
      expect(worker).toContain(record.aliasPath);
      expect(worker).toContain(record.aliasTarget);
    }
    expect(worker).toContain('"Cache-Control": "no-store"');
    expect(worker).toContain("status: 302");
    expect(worker).toContain("return plain(404");
    expect(worker).toContain('headers.set("Cache-Control", "public, max-age=31536000, immutable")');
    expect(worker).toContain("env.ASSETS.fetch(request)");
    const many: Snapshot = {
      ...snapshot,
      catalog: snapshot.catalog.map((record) => ({
        ...record,
        recommendedVersion: null,
        previewVersion: null,
        selectedVersion: null,
        recommendation: "none",
        aliasTarget: null,
      })),
      releases: Array.from({ length: 100 }, (_, index) => ({
        ...snapshot.releases[0]!,
        version: `1.0.${index}`,
      })),
    };
    expect(requiresWorker(many)).toBe(true);
  });

  it("derives decoded cases.jsonl without changing fixture JSON strings in the release data", () => {
    const release = snapshot.releases.find(
      (item) => item.id === "sliding-argmax-deque" && item.version === "1.0.1",
    ) as SnapshotRelease;
    const jsonl = buildCasesJsonl(release);
    expect(jsonl).not.toBeNull();
    const lines = (jsonl ?? "")
      .trim()
      .split("\n")
      .map(
        (line) =>
          JSON.parse(line) as {
            id: string;
            input: { x: number[]; k: number };
            expected?: number[];
          },
      );
    const tie = lines.find((line) => line.id === "tie");
    expect(tie?.input).toEqual({ x: [5, 5, 1], k: 2 });
    expect(tie?.expected).toEqual([0, 1]);
    const originalCase = release.document.cases?.find((item) => item.id === "tie");
    expect(originalCase?.input).toBe('{"x": [5, 5, 1], "k": 2}');
    expect(originalCase?.expected).toBe("[0, 1]");
  });

  it("keeps integer values as decimal strings with JSON Pointer paths in the snapshot", () => {
    const release = snapshot.releases.find(
      (item) => item.id === "sliding-argmax-deque" && item.version === "1.0.1",
    ) as SnapshotRelease;
    expect(release.document.observations?.[0]?.value).toBe("8192");
    expect(release.integerPointers).toContain("/observations/0/value");
    expect(release.document.parameters?.[0]?.min).toBe("1");
    expect(release.document.checks).toHaveLength(3);
  });
});

describe("homepage demonstration and agent context", () => {
  it("validates the selected sliding-argmax tie fixture and computes the broken variant", () => {
    expect(slidingArgmax([5, 5, 1], 2, false)).toEqual([0, 1]);
    expect(slidingArgmax([5, 5, 1], 2, true)).toEqual([1, 1]);
    const result = validateHomeDemo(snapshot);
    expect(result.valid).toBe(true);
    expect(result.releaseVersion).toBe("1.0.4");
    expect(result.expected).toEqual([0, 1]);
    expect(result.buggy).toEqual([1, 1]);
  });

  it("flags a missing or changed fixture instead of silently keeping the demonstration", () => {
    const broken: Snapshot = {
      ...snapshot,
      releases: snapshot.releases.map((release) =>
        release.id === "sliding-argmax-deque" && release.version === "1.0.4"
          ? {
              ...release,
              document: {
                ...release.document,
                cases: release.document.cases?.filter((item) => item.id !== "tie"),
              },
            }
          : release,
      ),
    };
    const result = validateHomeDemo(broken);
    expect(result.valid).toBe(false);
    expect(result.found).toBe(false);
    expect(result.message).toContain("editorial review");
  });

  it("builds full and short agent contexts with explicit omissions and digest scope", () => {
    const release = snapshot.releases.find(
      (item) => item.id === "sliding-argmax-deque" && item.version === "1.0.1",
    ) as SnapshotRelease;
    const full = buildAgentContext(snapshot, release, "full", false);
    const short = buildAgentContext(snapshot, release, "short", false);
    const instructed = buildAgentContext(snapshot, release, "short", true);
    expect(full).toContain("## Contract");
    expect(full).toContain("## Method");
    expect(full).toContain("## Invariants");
    expect(full).toContain("## Verification");
    expect(full).toContain("Digest scope: the SHA-256 above covers the original TOML bytes only");
    expect(full).toContain(
      "Exact TOML URL: https://algspec.org/specs/sliding-argmax-deque-1.0.1.toml",
    );
    expect(full).not.toContain(EDITOR_INSTRUCTION);
    expect(short).toContain("Omitted in this short summary");
    for (const omission of SHORT_OMISSIONS) expect(short).toContain(`- ${omission}`);
    expect(short).not.toContain("## Contract");
    expect(short.length).toBeLessThan(full.length);
    expect(instructed).toContain(EDITOR_INSTRUCTION);
    expect(instructed).not.toBe(short);
  });

  it("gives every format field a unique stable anchor and covers every root record heading", () => {
    const anchors = new Set<string>();
    for (const section of FORMAT_SECTIONS) {
      for (const field of section.fields) {
        const anchor = fieldAnchor(section.id, field.name);
        expect(anchors.has(anchor), `duplicate anchor ${anchor}`).toBe(false);
        anchors.add(anchor);
      }
    }
    for (const anchor of [
      "field-spec-id",
      "field-spec-version",
      "field-spec-canonical-url",
      "field-classification-properties",
      "field-assessment-supersession",
      "field-relations-conditions",
      "field-contract-inputs",
      "field-parameters-default",
      "field-method-steps",
      "field-invariants-statement",
      "field-operations-invariants",
      "field-complexity-space",
      "field-costs-worst",
      "field-performance-basis",
      "field-observations-unit",
      "field-checks-kind",
      "field-cases-input",
      "field-sources-locator",
      "field-reviews-independent",
    ]) {
      expect(anchors.has(anchor), `missing anchor ${anchor}`).toBe(true);
    }
  });
});
