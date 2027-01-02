// Pins discovery indexing, ranking reasons, capability states, task candidates, relationships, discovery exports and Worker routes.
// Not responsible for browser layout or Cloudflare host behavior; Playwright and smoke tests cover those.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import {
  buildCatalogApi,
  buildCatalogChangeReport,
  buildDiscoveryIndexes,
  buildSearchRecords,
  buildWorkerScript,
  curatedComparisons,
  evidenceBasis,
  selectedTaskCandidates,
} from "../../src/lib/derive.ts";
import {
  buildCapabilityStates,
  buildComparisonRecord,
  buildCurrentColumn,
  capabilityMatches,
  capabilityStateFor,
  comparisonMethodIds,
  comparisonTaskGroups,
  parseCapabilityFilters,
  reverseLabel,
} from "../../src/lib/compare-data.ts";
import { searchRecords, emptyFilters } from "../../src/lib/search.ts";
import {
  incomingForMethod,
  incomingForRelease,
  outgoingForRelease,
  suggestionsFor,
} from "../../src/lib/relationships.ts";
import {
  FORMAT_SECTIONS as FORMAT_12_SECTIONS,
  fieldAnchor as fieldAnchor12,
} from "../../src/data/format-1.2.ts";
import {
  DISCOVERY_FIELDS as DISCOVERY_FIELDS_13,
  FORMAT_SECTIONS as FORMAT_13_SECTIONS,
  fieldAnchor as fieldAnchor13,
} from "../../src/data/format-1.3.ts";
import {
  DISCOVERY_FIELDS as DISCOVERY_FIELDS_14,
  FORMAT_SECTIONS as FORMAT_14_SECTIONS,
  fieldAnchor as fieldAnchor14,
} from "../../src/data/format-1.4.ts";
import type { RelationshipEdge, Snapshot } from "../../src/lib/types.ts";

const snapshot = JSON.parse(
  readFileSync(join(process.cwd(), "build", "snapshot", "snapshot.json"), "utf8"),
) as Snapshot;
const searchRecordsBuilt = buildSearchRecords(snapshot);

function recommendedSnapshot(ids: string[]): Snapshot {
  return {
    ...snapshot,
    catalog: snapshot.catalog.map((record) => {
      if (ids.includes(record.id) && record.selectedVersion) {
        return {
          ...record,
          recommendedVersion: record.selectedVersion,
          previewVersion: null,
          recommendation: "recommended",
          aliasTarget: `/specs/${record.id}-${record.selectedVersion}.toml`,
        };
      }
      return {
        ...record,
        recommendedVersion: null,
        previewVersion: null,
        selectedVersion: null,
        recommendation: "none",
        aliasTarget: null,
      };
    }),
  };
}

describe("problem-oriented search and match explanations", () => {
  it("finds approximate membership candidates for a real problem description and explains the match", () => {
    const outcome = searchRecords(
      searchRecordsBuilt,
      "avoid disk reads for absent keys",
      emptyFilters(),
    );
    expect(outcome.partial).toBe(false);
    expect(outcome.results.length).toBeGreaterThan(0);
    const ids = outcome.results.map((item) => item.record.id);
    expect(ids).toContain("split-block-bloom-filter");
    expect(ids).toContain("bloom-filter");
    const split = outcome.results.find((item) => item.record.id === "split-block-bloom-filter");
    expect(split?.matchReason).toMatch(/problem phrase|task phrase|search term|alias/i);
    expect(split?.matchDetails.some((detail) => detail.term.length > 0)).toBe(true);
  });

  it("finds candidate filters for skipping records and ranks reviewed status before ID on ties", () => {
    const outcome = searchRecords(
      searchRecordsBuilt,
      "skip records that cannot contain a term",
      emptyFilters(),
    );
    expect(outcome.results.some((item) => item.record.id === "vector-quotient-filter")).toBe(true);
    const synthetic = [
      ...searchRecordsBuilt.slice(0, 1),
      {
        ...searchRecordsBuilt[0]!,
        id: "b-draft",
        title: "Tie Method",
        effectiveStatus: "draft",
        reviewStatus: "draft",
        searchFields: { ...searchRecordsBuilt[0]!.searchFields, title: "Tie Method", aliases: [] },
      },
      {
        ...searchRecordsBuilt[0]!,
        id: "c-reviewed",
        title: "Tie Method",
        effectiveStatus: "reviewed",
        reviewStatus: "reviewed",
        searchFields: { ...searchRecordsBuilt[0]!.searchFields, title: "Tie Method", aliases: [] },
      },
      {
        ...searchRecordsBuilt[0]!,
        id: "a-reviewed",
        title: "Tie Method",
        effectiveStatus: "reviewed",
        reviewStatus: "reviewed",
        searchFields: { ...searchRecordsBuilt[0]!.searchFields, title: "Tie Method", aliases: [] },
      },
    ];
    const tie = searchRecords(synthetic, "Tie Method", emptyFilters());
    expect(tie.results[0]?.record.id).toBe("a-reviewed");
    expect(tie.results[1]?.record.id).toBe("c-reviewed");
  });

  it("resolves task synonyms and aliases with original display terms and keeps duplicate aliases visible", () => {
    const outcome = searchRecords(searchRecordsBuilt, "moving-window-maximum", emptyFilters());
    expect(outcome.results.some((item) => item.record.id === "sliding-argmax-deque")).toBe(true);
    const aliasResult = searchRecords(searchRecordsBuilt, "VQF", emptyFilters());
    expect(aliasResult.results[0]?.record.id).toBe("vector-quotient-filter");
    expect(aliasResult.results[0]?.matchReason).toContain("Matched alias");
    const duplicate = [
      {
        ...searchRecordsBuilt[0]!,
        id: "method-one",
        title: "One",
        aliases: ["Shared name"],
        searchFields: {
          ...searchRecordsBuilt[0]!.searchFields,
          title: "One",
          aliases: ["Shared name"],
        },
      },
      {
        ...searchRecordsBuilt[0]!,
        id: "method-two",
        title: "Two",
        aliases: ["Shared name"],
        searchFields: {
          ...searchRecordsBuilt[0]!.searchFields,
          title: "Two",
          aliases: ["Shared name"],
        },
      },
    ];
    const both = searchRecords(duplicate, "Shared name", emptyFilters());
    expect(both.results.map((item) => item.record.id).sort()).toEqual(["method-one", "method-two"]);
    expect(both.partial).toBe(false);
  });

  it("preserves exact ID lookup for a withdrawn release instead of substituting another version", () => {
    const target = snapshot.catalog[0]!;
    const release = snapshot.releases.find((item) => item.id === target.id)!;
    const withdrawn: Snapshot = {
      ...snapshot,
      catalog: snapshot.catalog.map((record) =>
        record.id === target.id
          ? {
              ...record,
              recommendedVersion: null,
              previewVersion: null,
              selectedVersion: null,
              recommendation: "none",
              aliasTarget: null,
            }
          : record,
      ),
      releases: snapshot.releases.map((item) =>
        item.id === target.id && item.version === release.version
          ? {
              ...item,
              effectiveStatus: "withdrawn",
              notices: [
                {
                  version: item.version,
                  severity: "withdrawn",
                  date: "2026-12-30",
                  reason: "Fixture withdrawal.",
                },
              ],
            }
          : item,
      ),
    };
    const record = buildSearchRecords(withdrawn).find((item) => item.id === target.id);
    expect(record?.effectiveStatus).toBe("withdrawn");
    const results = searchRecords(buildSearchRecords(withdrawn), target.id, emptyFilters());
    expect(results.results[0]?.record.id).toBe(target.id);
  });

  it("separates true, false, unknown and inapplicable capability states", () => {
    const definition = snapshot.taxonomy.capabilities.find(
      (item) => item.key === "supports_deletion",
    )!;
    expect(
      capabilityStateFor({ supports_deletion: true }, definition, "approximate-membership", [
        "approximate-membership",
      ]),
    ).toBe("yes");
    expect(
      capabilityStateFor({ supports_deletion: false }, definition, "approximate-membership", [
        "approximate-membership",
      ]),
    ).toBe("no");
    expect(
      capabilityStateFor({}, definition, "approximate-membership", ["approximate-membership"]),
    ).toBe("unknown");
    expect(
      capabilityStateFor({ supports_deletion: true }, definition, "sorting", ["sorting"]),
    ).toBe("inapplicable");
    expect(capabilityMatches("no", "false")).toBe(true);
    expect(capabilityMatches("unknown", "false")).toBe(false);
    expect(capabilityMatches("inapplicable", "unknown")).toBe(false);
    expect(capabilityMatches("inapplicable", "")).toBe(true);

    const parsed = parseCapabilityFilters(
      new URLSearchParams(
        "cap.supports_deletion=false&cap.supports_deletion=true&cap.malformed=maybe&cap.stale_key=true",
      ),
      ["supports_deletion", "malformed"],
    );
    expect(parsed.filters.supports_deletion).toEqual(["false", "true"]);
    expect(parsed.malformed).toEqual([{ key: "malformed", value: "maybe" }]);
    expect(parsed.stale).toEqual(["stale_key"]);
  });

  it("builds task candidates from selected exact releases without treating drafts as recommendations", () => {
    const original = snapshot.catalog.find((record) => record.id === "binary-fuse-filter")!;
    const modified: Snapshot = {
      ...recommendedSnapshot(["bloom-filter"]),
      catalog: recommendedSnapshot(["bloom-filter"]).catalog.map((record) =>
        record.id === "binary-fuse-filter" && original.selectedVersion
          ? {
              ...record,
              recommendedVersion: null,
              previewVersion: original.selectedVersion,
              selectedVersion: original.selectedVersion,
              recommendation: "preview",
              aliasTarget: null,
            }
          : record,
      ),
    };
    const candidates = selectedTaskCandidates(modified, "approximate-membership");
    expect(candidates.length).toBeGreaterThan(1);
    expect(candidates[0]?.recommendation).toBe("recommended");
    expect(candidates.some((item) => item.recommendation === "preview")).toBe(true);
    expect(
      candidates.every(
        (item) => item.recommendation === "recommended" || item.recommendation === "preview",
      ),
    ).toBe(true);
    expect(candidates.map((item) => item.release.id)).toContain("bloom-filter");
    expect(candidates.map((item) => item.release.id)).toContain("binary-fuse-filter");
    expect(
      candidates.every((item) => item.release.resolvedTasks.includes("approximate-membership")),
    ).toBe(true);
    const estimated = buildCapabilityStates(
      modified.taxonomy.capabilities,
      candidates[0]!.release.resolvedTasks,
      candidates[0]!.release.document.capabilities,
    );
    expect(Object.keys(estimated).length).toBeGreaterThan(0);
  });
});

describe("machine-readable discovery indexes and change reports", () => {
  it("publishes schema 1.0 indexes with one shared snapshot and required fields, sorted deterministically", () => {
    const indexes = buildDiscoveryIndexes(snapshot);
    for (const value of Object.values(indexes)) {
      const root = value as { schema: string; snapshot: string; items: unknown[] };
      expect(root.schema).toBe("1.0");
      expect(root.snapshot).toBe(snapshot.snapshot);
      expect(Array.isArray(root.items)).toBe(true);
    }
    const catalog = indexes.catalog as { items: Array<Record<string, unknown>> };
    const catalogIds = catalog.items.map((item) => String(item.id));
    expect(catalogIds).toEqual([...catalogIds].sort());
    for (const item of catalog.items) {
      expect(typeof item.title).toBe("string");
      expect(item.page).toBe(`/specs/${String(item.id)}/`);
      const releases = item.releases as Array<{
        version: string;
        format: string;
        status: string;
        withdrawn: boolean;
        page: string;
        download: string;
      }>;
      expect(releases.every((release) => typeof release.withdrawn === "boolean")).toBe(true);
      expect(releases.map((release) => release.version)).toEqual(
        [...releases.map((release) => release.version)].sort((left, right) => {
          const a = left.split(".").map(Number);
          const b = right.split(".").map(Number);
          for (let index = 0; index < 3; index += 1) {
            if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) - (b[index] ?? 0);
          }
          return 0;
        }),
      );
      const catalogRecord = snapshot.catalog.find((record) => record.id === item.id);
      if (catalogRecord?.recommendedVersion) {
        expect(item.recommended).toBe(catalogRecord.recommendedVersion);
        expect(typeof item.summary).toBe("string");
      } else {
        expect(item.recommended).toBeUndefined();
        expect(item.summary).toBeUndefined();
      }
      for (const release of releases) {
        if (release.format === "1.3") {
          expect("independent_ai_review" in release, String(item.id)).toBe(true);
          expect("human_review" in release, String(item.id)).toBe(true);
        }
      }
    }
    const tasks = indexes.tasks as { items: Array<Record<string, unknown>> };
    const taxonomy = indexes.taxonomy as { items: Array<Record<string, unknown>> };
    const relationships = indexes.relationships as { items: Array<Record<string, unknown>> };
    expect(
      tasks.items.every(
        (item) =>
          typeof item.label === "string" &&
          Array.isArray(item.entries) &&
          Array.isArray(item.capabilities),
      ),
    ).toBe(true);
    expect(
      taxonomy.items.every((item) =>
        ["dimension", "key", "label", "definition", "synonyms", "phrases"].every(
          (key) => key in item,
        ),
      ),
    ).toBe(true);
    expect(relationships.items.length).toBe(snapshot.relationships.length);
  });

  it("includes recommendation-specific fields only for recommended catalog items", () => {
    const modified = recommendedSnapshot(["bloom-filter", "binary-fuse-filter"]);
    const indexes = buildDiscoveryIndexes(modified);
    const catalog = indexes.catalog as { items: Array<Record<string, unknown>> };
    const bloom = catalog.items.find((item) => item.id === "bloom-filter")!;
    expect(bloom.recommended).toBe(
      modified.catalog.find((record) => record.id === "bloom-filter")?.recommendedVersion,
    );
    expect(typeof bloom.summary).toBe("string");
    expect(bloom.classification).toBeTruthy();
    expect(bloom.discovery).toBeTruthy();
    expect(bloom.capabilities).toMatchObject({ supports_deletion: false });
    const other = catalog.items.find((item) => item.id === "sliding-argmax-deque")!;
    expect(other.recommended).toBeUndefined();
    expect(other.capabilities).toBeUndefined();
    const bloomReleases = bloom.releases as Array<{ version: string }>;
    expect(bloomReleases.some((release) => release.version === String(bloom.recommended))).toBe(
      true,
    );
  });

  it("derives current comparison records per method and canonical comparison paths", () => {
    const modified = recommendedSnapshot(["bloom-filter", "binary-fuse-filter"]);
    expect(comparisonMethodIds(modified)).toHaveLength(
      new Set([
        ...modified.catalog.map((record) => record.id),
        ...modified.releases.map((release) => release.id),
      ]).size,
    );
    const column = buildCurrentColumn(modified, "bloom-filter");
    expect(column.release?.version).toBe(
      modified.catalog.find((record) => record.id === "bloom-filter")?.recommendedVersion,
    );
    expect(column.capabilityStates["approximate-membership"]?.supports_deletion).toBe("no");
    const unavailable = buildCurrentColumn(modified, "sliding-argmax-deque");
    expect(unavailable.release).toBeNull();
    expect(unavailable.unavailableReason).toContain("No current recommendation");
    const record = buildComparisonRecord(modified, "binary-fuse-filter");
    expect(record.snapshot).toBe(modified.snapshot);
    const groups = comparisonTaskGroups(
      [column, buildCurrentColumn(modified, "binary-fuse-filter")],
      modified.taxonomy,
    );
    expect(groups.some((group) => group.taskId === "approximate-membership")).toBe(true);
    expect(groups.flatMap((group) => group.capabilities.map((item) => item.anchor))).toContain(
      "/capabilities/latest/#capability-supports_deletion",
    );
    expect(
      groups[0]?.capabilities.every((capability) => Object.values(capability.states).length === 2),
    ).toBe(true);
    expect(curatedComparisons(modified).some((item) => item.path.startsWith("/compare/"))).toBe(
      true,
    );
  });

  it("reports recommendation changes, new edges, task changes and affected pages", () => {
    const before = recommendedSnapshot([]);
    const after = recommendedSnapshot(["bloom-filter"]);
    const report = buildCatalogChangeReport(before, after) as {
      recommendationChanges: Array<{ id: string; before: string | null; after: string | null }>;
      affectedPages: string[];
    };
    expect(report.recommendationChanges).toContainEqual({
      id: "bloom-filter",
      before: null,
      after: after.catalog.find((record) => record.id === "bloom-filter")?.recommendedVersion,
    });
    expect(report.affectedPages).toContain("/specs/bloom-filter/");
    expect(report.affectedPages).toContain("/specs/bloom-filter.toml");
  });
});

describe("relationships, reverse labels and suggestions", () => {
  it("supports all twelve relationship types and their reverse labels", () => {
    expect(reverseLabel("alternative")).toBe("Alternative");
    expect(reverseLabel("variant-of")).toBe("Has variant");
    expect(reverseLabel("supersedes")).toBe("Superseded by");
    expect(reverseLabel("superseded-by")).toBe("Supersedes");
    expect(reverseLabel("component-of")).toBe("Has component");
    expect(reverseLabel("uses")).toBe("Used by");
    expect(reverseLabel("complements")).toBe("Complements");
    expect(reverseLabel("derived-from")).toBe("Basis for");
    expect(reverseLabel("specialization-of")).toBe("Generalization of");
    expect(reverseLabel("generalization-of")).toBe("Specialization of");
    expect(reverseLabel("compared-with")).toBe("Compared with");
    expect(reverseLabel("inspired-by")).toBe("Inspired");
  });

  it("renders pinned and unpinned reverse navigation separately with attribution", () => {
    const target = snapshot.catalog[0]!;
    const declaring = snapshot.releases[0]!;
    const edge: RelationshipEdge = {
      from: declaring.id,
      from_version: declaring.version,
      to: target.id,
      kind: "uses",
      reason: "Declared reason kept verbatim.",
      sources: ["s1"],
      origin: "declared",
    };
    const pinned: RelationshipEdge = {
      ...edge,
      to_version: declaring.version,
      kind: "alternative",
      reason: "Pinned reason kept verbatim.",
      origin: "editorial",
    };
    const synthetic: Snapshot = { ...snapshot, relationships: [edge, pinned] };
    expect(incomingForMethod(synthetic, target.id)).toHaveLength(2);
    const releaseIncoming = incomingForRelease(synthetic, declaring.id, declaring.version);
    expect(releaseIncoming.thisRelease.every((row) => row.toVersion === declaring.version)).toBe(
      true,
    );
    expect(releaseIncoming.thisMethod.every((row) => row.toVersion === null)).toBe(true);
    const release = snapshot.releases.find(
      (item) => item.id === declaring.id && item.version === declaring.version,
    )!;
    const outgoing = outgoingForRelease(synthetic, release);
    expect(outgoing.length).toBeGreaterThanOrEqual(0);
    expect(suggestionsFor(snapshot, declaring.id)).toEqual(
      snapshot.suggestions[declaring.id] ?? [],
    );
  });
});

describe("format 1.2 reference and generated Worker", () => {
  it("covers discovery, capability and relationship anchors for edition 1.2", () => {
    const anchors = new Set<string>();
    for (const section of FORMAT_12_SECTIONS) {
      for (const field of section.fields) {
        const anchor = fieldAnchor12(section.id, field.name);
        expect(anchors.has(anchor)).toBe(false);
        anchors.add(anchor);
      }
    }
    expect(anchors.has("field-discovery-problems")).toBe(true);
    expect(anchors.has("field-capabilities-key")).toBe(true);
    expect(anchors.has("field-relations-kind")).toBe(true);
    expect(
      FORMAT_12_SECTIONS.find((section) => section.id === "relations")?.fields.find(
        (field) => field.name === "kind",
      )?.rule,
    ).toContain("compared-with");
  });

  it("covers status, validation date and review anchors for edition 1.3", () => {
    const anchors = new Set<string>();
    for (const section of FORMAT_13_SECTIONS) {
      for (const field of section.fields) {
        const anchor = fieldAnchor13(section.id, field.name);
        expect(anchors.has(anchor)).toBe(false);
        anchors.add(anchor);
      }
    }
    for (const anchor of [
      "field-spec-format",
      "field-spec-status",
      "field-spec-independent-ai-review",
      "field-spec-human-review",
      "field-discovery-problems",
      "field-capabilities-key",
      "field-reviews-independent",
    ]) {
      expect(anchors.has(anchor), `missing anchor ${anchor}`).toBe(true);
    }
    const specFields = FORMAT_13_SECTIONS.find((section) => section.id === "spec")?.fields ?? [];
    expect(specFields.find((field) => field.name === "status")?.rule).toContain("published");
    expect(specFields.find((field) => field.name === "independent_ai_review")?.type).toBe(
      "BlankDate",
    );
    expect(DISCOVERY_FIELDS_13.find(([id]) => id === "spec")?.[2]).toContain(
      "independent_ai_review",
    );
  });

  it("covers randomness profile anchors and discovery coverage for edition 1.4", () => {
    const anchors = new Set<string>();
    for (const section of FORMAT_14_SECTIONS) {
      for (const field of section.fields) {
        const anchor = fieldAnchor14(section.id, field.name);
        expect(anchors.has(anchor)).toBe(false);
        anchors.add(anchor);
      }
    }
    for (const anchor of [
      "field-randomness-result-correctness",
      "field-randomness-randomness-phase",
      "field-randomness-runtime-guarantee",
      "field-randomness-space-guarantee",
      "field-randomness-failure-detection",
      "field-randomness-failure-recovery",
      "field-randomness-reproducibility",
      "field-randomness-error-configurability",
    ]) {
      expect(anchors.has(anchor), `missing anchor ${anchor}`).toBe(true);
    }
    expect(FORMAT_14_SECTIONS.find((section) => section.id === "randomness")?.intro).toContain(
      "classification.properties includes randomized",
    );
    expect(DISCOVERY_FIELDS_14.some(([id]) => id === "randomness")).toBe(true);
  });

  it("exports format 1.3 validation dates, status labels and AI-tested evidence", () => {
    const targetId = "sliding-argmax-deque";
    const targetVersion = "1.0.2";
    const base = snapshot.releases.find(
      (release) => release.id === targetId && release.version === targetVersion,
    )!;
    const modified: Snapshot = {
      ...snapshot,
      catalog: snapshot.catalog.map((record) =>
        record.id === targetId
          ? {
              ...record,
              recommendedVersion: targetVersion,
              previewVersion: null,
              selectedVersion: targetVersion,
              recommendation: "recommended",
              aliasTarget: `/specs/${targetId}-${targetVersion}.toml`,
            }
          : record,
      ),
      releases: snapshot.releases.map((release) =>
        release.id === targetId && release.version === targetVersion
          ? {
              ...release,
              format: "1.3",
              status: "published",
              effectiveStatus: "published",
              formatUrl: "https://algspec.org/formats/1.3/",
              independent_ai_review: "2026-12-30",
              human_review: "",
              document: {
                ...release.document,
                spec: {
                  ...release.document.spec,
                  format: "1.3",
                  format_url: "https://algspec.org/formats/1.3/",
                  status: "published",
                  independent_ai_review: "2026-12-30",
                  human_review: "",
                },
              },
            }
          : release,
      ),
    };
    const release = modified.releases.find(
      (item) => item.id === targetId && item.version === targetVersion,
    )!;
    expect(evidenceBasis(release)).toBe("ai-tested");
    const indexes = buildDiscoveryIndexes(modified);
    const catalog = indexes.catalog as {
      items: Array<{ id: string; releases: Array<Record<string, unknown>> }>;
    };
    const item = catalog.items.find((entry) => entry.id === targetId)!;
    const listed = item.releases.find((entry) => entry.version === targetVersion)!;
    expect(listed.format).toBe("1.3");
    expect(listed.independent_ai_review).toBe("2026-12-30");
    expect(listed.human_review).toBe("");
    const api = buildCatalogApi(modified, "test-sha") as {
      entries: Array<{ id: string; releases: Array<Record<string, unknown>> }>;
    };
    const apiItem = api.entries.find((entry) => entry.id === targetId)!;
    const apiRelease = apiItem.releases.find((entry) => entry.version === targetVersion)!;
    expect(apiRelease.independent_ai_review).toBe("2026-12-30");
    expect(apiRelease.human_review).toBe("");
    const search = buildSearchRecords(modified).find((record) => record.id === targetId)!;
    expect(search.format).toBe("1.3");
    expect(search.effectiveStatus).toBe("published");
    expect(search.evidenceBasis).toBe("ai-tested");
    const worker = buildWorkerScript(modified, {});
    expect(worker).toContain("Published · AI tested");
    expect(worker).toContain("Independent AI review");
    expect(worker).toContain("Draft · Ready to use");
    expect(base.document.spec.format).toBe("1.2");
  });

  const tempDir = mkdtempSync(join(tmpdir(), "algspec-worker-"));
  afterAll(() => rmSync(tempDir, { recursive: true, force: true }));

  async function loadWorker(modified: Snapshot) {
    const file = join(tempDir, `worker-${Math.random().toString(16).slice(2)}.mjs`);
    writeFileSync(file, buildWorkerScript(modified, {}));
    const module = (await import(pathToFileURL(file).href)) as {
      default: {
        fetch(
          request: Request,
          env: { ASSETS: { fetch(request: Request): Promise<Response> } },
        ): Promise<Response>;
      };
    };
    const records = new Map<string, Record<string, unknown>>();
    for (const id of comparisonMethodIds(modified)) {
      records.set(
        `/data/v1/compare/${id}.json`,
        buildComparisonRecord(modified, id) as unknown as Record<string, unknown>,
      );
    }
    const spelled = new Map<string, string>();
    for (const release of modified.releases) {
      spelled.set(release.tomlPath, `/specs/${release.id}/${release.version}/`);
    }
    const env = {
      ASSETS: {
        async fetch(request: Request): Promise<Response> {
          const url = new URL(request.url);
          const path = url.pathname;
          if (records.has(path)) {
            return new Response(JSON.stringify(records.get(path)), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (spelled.has(path)) {
            return new Response("original toml bytes", { status: 200 });
          }
          return new Response("asset not found", { status: 404 });
        },
      },
    };
    return { worker: module.default, env, records, spelled };
  }

  it("renders canonical current comparisons with redirects, capability states, notices and 404s", async () => {
    const modified = recommendedSnapshot(["bloom-filter", "binary-fuse-filter"]);
    modified.releases = modified.releases.map((release) =>
      release.id === "bloom-filter" &&
      release.version ===
        modified.catalog.find((record) => record.id === "bloom-filter")?.recommendedVersion
        ? {
            ...release,
            notices: [
              {
                version: release.version,
                severity: "advisory" as const,
                date: "2026-12-30",
                reason: "Fixture advisory.",
              },
            ],
          }
        : release,
    );
    const { worker, env } = await loadWorker(modified);
    const canonical = await worker.fetch(
      new Request("https://algspec.org/compare/binary-fuse-filter/bloom-filter/"),
      env,
    );
    expect(canonical.status).toBe(200);
    const html = await canonical.text();
    expect(html).toContain("https://algspec.org/compare/binary-fuse-filter/bloom-filter/");
    expect(html).toContain("Fixture advisory.");
    expect(html).toContain(" vs Bloom filter | AlgSpec</title>");
    expect(html).not.toContain('name="robots" content="noindex"');
    expect(html).toContain("supports_deletion");
    expect(html).toContain('href="/formats/latest/">Format</a>');
    expect(html).toContain('href="/capabilities/latest/#capability-supports_deletion"');
    expect(html).toContain("Download bloom-filter-");
    const redirected = await worker.fetch(
      new Request("https://algspec.org/compare/bloom-filter/binary-fuse-filter/"),
      env,
    );
    expect(redirected.status).toBe(302);
    expect(redirected.headers.get("location")).toBe("/compare/binary-fuse-filter/bloom-filter/");
    expect(redirected.headers.get("cache-control")).toBe("no-store");

    const missingSlash = await worker.fetch(
      new Request("https://algspec.org/compare/binary-fuse-filter/bloom-filter"),
      env,
    );
    expect(missingSlash.status).toBe(302);
    expect(missingSlash.headers.get("location")).toBe("/compare/binary-fuse-filter/bloom-filter/");

    for (const invalidPath of [
      "/compare/bloom-filter/",
      "/compare/bloom-filter/bloom-filter/",
      "/compare/unknown-method/bloom-filter/",
      "/compare/bloom-filter/binary-fuse-filter/vector-quotient-filter/standard-ribbon-filter/sliding-argmax-deque/",
    ]) {
      const response = await worker.fetch(new Request(`https://algspec.org${invalidPath}`), env);
      expect(response.status, invalidPath).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }

    const unavailable = await worker.fetch(
      new Request("https://algspec.org/compare/binary-fuse-filter/sliding-argmax-deque/"),
      env,
    );
    expect(unavailable.status).toBe(200);
    const unavailableHtml = await unavailable.text();
    expect(unavailableHtml).toContain("No current recommendation");
    expect(unavailableHtml).toContain("/specs/sliding-argmax-deque/");

    const head = await worker.fetch(
      new Request("https://algspec.org/compare/binary-fuse-filter/bloom-filter/", {
        method: "HEAD",
      }),
      env,
    );
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
  });

  it("returns a retryable 503 when a comparison record is missing or from another snapshot", async () => {
    const modified = recommendedSnapshot(["bloom-filter", "binary-fuse-filter"]);
    const { worker, env, records } = await loadWorker(modified);
    const bloomKey = "/data/v1/compare/bloom-filter.json";
    const record = records.get(bloomKey)!;
    records.set(bloomKey, { ...record, snapshot: "different-snapshot" });
    const response = await worker.fetch(
      new Request("https://algspec.org/compare/binary-fuse-filter/bloom-filter/"),
      env,
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("retry-after")).toBe("1");
    records.delete(bloomKey);
    const missing = await worker.fetch(
      new Request("https://algspec.org/compare/binary-fuse-filter/bloom-filter/"),
      env,
    );
    expect(missing.status).toBe(503);
  });

  it("owns TOML aliases, pinned headers and task synonym redirects", async () => {
    const modified = recommendedSnapshot(["bloom-filter"]);
    const { worker, env } = await loadWorker(modified);
    const alias = await worker.fetch(
      new Request("https://algspec.org/specs/bloom-filter.toml"),
      env,
    );
    expect(alias.status).toBe(302);
    expect(alias.headers.get("location")).toBe(
      `/specs/bloom-filter-${modified.catalog.find((record) => record.id === "bloom-filter")?.recommendedVersion}.toml`,
    );
    expect(alias.headers.get("cache-control")).toBe("no-store");
    const missingAlias = await worker.fetch(
      new Request("https://algspec.org/specs/sliding-argmax-deque.toml"),
      env,
    );
    expect(missingAlias.status).toBe(404);
    expect(missingAlias.headers.get("cache-control")).toBe("no-store");
    const pinnedPath = modified.releases[0]!.tomlPath;
    const pinned = await worker.fetch(new Request(`https://algspec.org${pinnedPath}`), env);
    expect(pinned.status).toBe(200);
    expect(pinned.headers.get("content-type")).toBe("application/toml");
    expect(pinned.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await pinned.text()).toBe("original toml bytes");
    const synonym = await worker.fetch(
      new Request("https://algspec.org/tasks/moving-window-maximum/"),
      env,
    );
    expect(synonym.status).toBe(302);
    expect(synonym.headers.get("location")).toBe("/tasks/sliding-window-maximum/");
  });
});
