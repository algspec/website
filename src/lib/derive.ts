// Derives search, machine API, Markdown, fixture and hosting-rule artifacts from the validated snapshot.
// Not responsible for writing files, running Astro or modifying validated release data.
// Called by scripts/prepare-specs.ts after the validator produces snapshot.json.
import type {
  CatalogRecord,
  SearchIndex,
  SearchRecord,
  Snapshot,
  SnapshotRelease,
  SpecDocument,
} from "./types.ts";

export function evidenceBasis(release: SnapshotRelease): SearchRecord["evidenceBasis"] {
  const reviews = release.document.reviews ?? [];
  if (reviews.some((review) => review.kind === "reproduction" && review.result === "pass"))
    return "reproduced";
  if (reviews.some((review) => review.kind === "editorial" && review.result === "pass"))
    return "editorial-review";
  return "unreviewed";
}

function selectedOrLatest(
  snapshot: Snapshot,
  catalog: CatalogRecord,
): { release: SnapshotRelease | null; selected: boolean; latest: SnapshotRelease | null } {
  const releases = snapshot.releases
    .filter((release) => release.id === catalog.id)
    .sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true }));
  const latest = releases[0] ?? null;
  const selected = catalog.selectedVersion
    ? (releases.find((release) => release.version === catalog.selectedVersion) ?? null)
    : null;
  return { release: selected, selected: selected !== null, latest };
}

export function buildSearchRecords(snapshot: Snapshot): SearchRecord[] {
  const records: SearchRecord[] = [];
  for (const catalog of [...snapshot.catalog].sort((a, b) => a.id.localeCompare(b.id, "en"))) {
    const { release, selected, latest } = selectedOrLatest(snapshot, catalog);
    const source = release ?? latest;
    if (!source) {
      records.push({
        id: catalog.id,
        title: catalog.id,
        aliases: [],
        version: null,
        selected: false,
        recommendation: "none",
        status: "unavailable",
        effectiveStatus: "unavailable",
        evidenceBasis: "unreviewed",
        kind: "unknown",
        summary: "No release is available for this catalog ID.",
        problem: "No release is available for this catalog ID.",
        condition: "No selection condition is available.",
        drawback: "Unspecified",
        domains: [],
        tasks: [],
        techniques: [],
        execution: [],
        properties: [],
        implementation: "unspecified",
        reviewStatus: "unavailable",
        updated: "",
        pagePath: `/specs/${catalog.id}/`,
        releasePagePath: null,
        tomlPath: null,
        aliasPath: catalog.aliasPath,
        license: "",
        searchFields: {
          title: catalog.id,
          aliases: [],
          tasks: [],
          techniques: [],
          domains: [],
          summary: "",
          applications: [],
        },
      });
      continue;
    }
    const doc = source.document;
    const classification = doc.classification;
    const assessment = doc.assessment;
    const reviewStatus = release
      ? release.effectiveStatus
      : latest
        ? latest.effectiveStatus
        : "unavailable";
    const status = release ? release.status : latest ? latest.status : "unavailable";
    const version = release ? release.version : null;
    const pagePath = release ? release.releasePagePath : `/specs/${catalog.id}/`;
    const condition =
      assessment.selection_advice?.trim() ||
      assessment.applications[0] ||
      "No selection condition specified.";
    const drawback = assessment.drawbacks[0] || "Unspecified";
    records.push({
      id: catalog.id,
      title: source.title,
      aliases: classification.aliases ?? [],
      version,
      selected,
      recommendation: catalog.recommendation,
      status,
      effectiveStatus: reviewStatus,
      evidenceBasis: evidenceBasis(source),
      kind: classification.kind,
      summary: doc.spec.summary,
      problem: doc.spec.summary,
      condition,
      drawback,
      domains: classification.domains,
      tasks: classification.tasks,
      techniques: classification.techniques,
      execution: classification.execution,
      properties: classification.properties,
      implementation: assessment.implementation,
      reviewStatus,
      updated: source.updated,
      pagePath,
      releasePagePath: release ? release.releasePagePath : null,
      tomlPath: release ? release.tomlPath : null,
      aliasPath: catalog.aliasPath,
      license: source.license,
      searchFields: {
        title: source.title,
        aliases: classification.aliases ?? [],
        tasks: classification.tasks,
        techniques: classification.techniques,
        domains: classification.domains,
        summary: doc.spec.summary,
        applications: assessment.applications,
      },
    });
  }
  return records;
}

export function buildSearchIndex(snapshot: Snapshot): SearchIndex {
  return {
    schemaVersion: 1,
    specsCommit: snapshot.specsCommit,
    records: buildSearchRecords(snapshot),
  };
}

function noticeList(notices: SnapshotRelease["notices"]) {
  return notices.map((notice) => ({
    version: notice.version,
    severity: notice.severity,
    date: notice.date,
    reason: notice.reason,
    ...(notice.replacement ? { replacement: notice.replacement } : {}),
  }));
}

export function buildCatalogApi(
  snapshot: Snapshot,
  websiteCommit: string,
): Record<string, unknown> {
  const entries = [...snapshot.catalog]
    .sort((a, b) => a.id.localeCompare(b.id, "en"))
    .map((catalog) => {
      const releases = snapshot.releases
        .filter((release) => release.id === catalog.id)
        .sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true }));
      const selected = catalog.selectedVersion
        ? (releases.find((release) => release.version === catalog.selectedVersion) ?? null)
        : null;
      const discoverySource = selected ?? releases[0] ?? null;
      const doc = discoverySource?.document;
      const releaseHistory = [...releases].reverse().map((release) => {
        const base: Record<string, unknown> = {
          version: release.version,
          format: release.format,
          formatUrl: release.formatUrl,
          license: release.license,
          date: release.updated,
          status: release.status,
          effectiveStatus: release.effectiveStatus,
          notices: noticeList(release.notices),
          pagePath: release.releasePagePath,
          exactDownloadPath: release.tomlPath,
          canonicalUrl: release.canonicalUrl,
          bytes: release.bytes,
          sha256: release.sha256,
          markdownPath: `${release.releasePagePath}spec.md`,
        };
        if (release.document.cases && release.document.cases.length > 0) {
          base.casesPath = `${release.releasePagePath}cases.jsonl`;
        }
        if (catalog.recommendedVersion === release.version) {
          base.rollingDownloadPath = catalog.aliasPath;
        }
        return base;
      });
      return {
        id: catalog.id,
        title: doc?.spec.title ?? catalog.id,
        summary: doc?.spec.summary ?? "No release is available for this catalog ID.",
        aliases: doc?.classification.aliases ?? [],
        classification: doc?.classification ?? null,
        implementation: doc?.assessment.implementation ?? null,
        selection: doc
          ? {
              supersession: doc.assessment.supersession,
              selectionAdvice: doc.assessment.selection_advice ?? null,
            }
          : null,
        recommendedVersion: catalog.recommendedVersion,
        previewVersion: catalog.previewVersion,
        selectedVersion: catalog.selectedVersion,
        discovery: selected
          ? null
          : {
              reason:
                releases.length === 0
                  ? "No releases are available."
                  : "No release is selected for recommendation or preview; see the release history.",
              historyPagePath: `/specs/${catalog.id}/`,
            },
        releases: releaseHistory,
      };
    });
  return {
    schemaVersion: 1,
    apiVersion: "v1",
    specsCommit: snapshot.specsCommit,
    websiteCommit,
    entries,
  };
}

export function buildReleaseApi(
  snapshot: Snapshot,
  release: SnapshotRelease,
  websiteCommit: string,
): Record<string, unknown> {
  const catalog = snapshot.catalog.find((record) => record.id === release.id) ?? null;
  return {
    schemaVersion: 1,
    apiVersion: "v1",
    specsCommit: snapshot.specsCommit,
    websiteCommit,
    release: {
      id: release.id,
      version: release.version,
      format: release.format,
      formatUrl: release.formatUrl,
      license: release.license,
      date: release.updated,
      status: release.status,
      effectiveStatus: release.effectiveStatus,
      canonicalUrl: release.canonicalUrl,
      pagePath: release.releasePagePath,
      exactDownloadPath: release.tomlPath,
      bytes: release.bytes,
      sha256: release.sha256,
      sourcePath: release.sourcePath,
    },
    site: {
      recommended: catalog?.recommendedVersion === release.version,
      preview: catalog?.previewVersion === release.version,
      selected: catalog?.selectedVersion === release.version,
      notices: noticeList(release.notices),
      markdownPath: `${release.releasePagePath}spec.md`,
      ...(release.document.cases && release.document.cases.length > 0
        ? { casesPath: `${release.releasePagePath}cases.jsonl` }
        : {}),
    },
    integerPointers: release.integerPointers,
    document: release.document,
  };
}

export function buildCasesJsonl(release: SnapshotRelease): string | null {
  const cases = release.document.cases;
  if (!cases || cases.length === 0) return null;
  return (
    cases
      .map((item) => {
        const line: Record<string, unknown> = {
          id: item.id,
          operation: item.operation,
          input: JSON.parse(item.input) as unknown,
        };
        if (item.expected !== undefined) line.expected = JSON.parse(item.expected) as unknown;
        if (item.error !== undefined) line.error = item.error;
        return JSON.stringify(line);
      })
      .join("\n") + "\n"
  );
}

function list(values: string[] | undefined): string {
  if (!values || values.length === 0) return "_Unspecified._";
  return values.map((value) => `- ${value}`).join("\n");
}

function paragraph(title: string, value: string | undefined): string {
  return value ? `## ${title}\n\n${value}\n` : "";
}

export function buildSpecMarkdown(snapshot: Snapshot, release: SnapshotRelease): string {
  const doc = release.document;
  const notices = release.notices;
  const relations = doc.relations ?? [];
  const parameters = doc.parameters ?? [];
  const observations = doc.observations ?? [];
  const cases = doc.cases ?? [];
  const sources = doc.sources ?? [];
  const reviews = doc.reviews ?? [];
  const lines: string[] = [];
  lines.push(`# ${doc.spec.title}`, "");
  lines.push(`> ${doc.spec.summary}`, "");
  lines.push(`- Algorithm ID: \`${release.id}\``);
  lines.push(`- Release: \`${release.version}\``);
  lines.push(`- Format: [${release.format}](${snapshot.format.url})`);
  lines.push(`- Status: ${release.status}; effective status: ${release.effectiveStatus}`);
  lines.push(`- Updated: ${release.updated}`);
  lines.push(`- License: ${release.license}`);
  lines.push(`- Authors: ${doc.spec.authors.join(", ")}`);
  lines.push(`- Original TOML: ${release.canonicalUrl}`);
  lines.push(`- Release page: https://algspec.org${release.releasePagePath}`);
  lines.push(`- SHA-256 of original TOML: \`${release.sha256}\` (${release.bytes} bytes)`);
  lines.push("");
  lines.push(
    "This Markdown is derived from the original TOML for reading. Cite or verify the original file when reproducing results.[^original]",
    "",
  );
  if (notices.length > 0) {
    lines.push("## Notices", "");
    for (const notice of notices) {
      const replacement = notice.replacement
        ? ` Replacement: ${notice.replacement.id ?? "unspecified"}${notice.replacement.version ? `@${notice.replacement.version}` : ""}.`
        : "";
      lines.push(
        `- **${notice.severity.toUpperCase()} (${notice.date}):** ${notice.reason}${replacement}`,
      );
    }
    lines.push("");
  }
  lines.push(paragraph("Origin", doc.spec.origin));
  if (doc.spec.change) lines.push(paragraph("Change", doc.spec.change));
  lines.push("## Classification", "");
  lines.push(`- Kind: ${doc.classification.kind}`);
  lines.push(`- Domains: ${doc.classification.domains.join(", ")}`);
  lines.push(`- Tasks: ${doc.classification.tasks.join(", ")}`);
  lines.push(`- Techniques: ${doc.classification.techniques.join(", ")}`);
  lines.push(`- Inputs: ${doc.classification.inputs.join(", ")}`);
  lines.push(`- Access: ${doc.classification.access.join(", ")}`);
  lines.push(`- Execution: ${doc.classification.execution.join(", ")}`);
  lines.push(`- Properties: ${doc.classification.properties.join(", ")}`);
  if (doc.classification.aliases?.length)
    lines.push(`- Aliases: ${doc.classification.aliases.join("; ")}`);
  if (doc.classification.tags?.length) lines.push(`- Tags: ${doc.classification.tags.join(", ")}`);
  lines.push("");
  lines.push("## Assessment", "");
  lines.push("### Applications", "", list(doc.assessment.applications));
  lines.push("", "### Avoid when", "", list(doc.assessment.avoid));
  lines.push("", "### Strengths", "", list(doc.assessment.strengths));
  lines.push("", "### Drawbacks", "", list(doc.assessment.drawbacks));
  lines.push("", `- Implementation difficulty: ${doc.assessment.implementation}`);
  lines.push(`- Difficulty reason: ${doc.assessment.difficulty_reason}`);
  lines.push(`- Supersession: ${doc.assessment.supersession}`);
  if (doc.assessment.selection_advice)
    lines.push(`- Selection advice: ${doc.assessment.selection_advice}`);
  lines.push("", "### Failure modes", "", list(doc.assessment.failure_modes), "");
  if (relations.length > 0) {
    lines.push("## Relations", "");
    for (const relation of relations) {
      const target = relation.entry
        ? `${relation.target} (${relation.entry}${relation.version ? `@${relation.version}` : ""})`
        : relation.target;
      lines.push(
        `- **${relation.kind}** ${target}: ${relation.reason}${relation.conditions ? ` Conditions: ${relation.conditions}` : ""}`,
      );
    }
    lines.push("");
  }
  lines.push("## Contract", "");
  lines.push(
    `### Inputs`,
    "",
    doc.contract.inputs,
    "",
    "### Outputs",
    "",
    doc.contract.outputs,
    "",
  );
  lines.push("### Preconditions", "", list(doc.contract.preconditions), "");
  lines.push("### Postconditions", "", list(doc.contract.postconditions), "");
  lines.push("### Errors", "", list(doc.contract.errors), "");
  lines.push("### Edge cases", "", list(doc.contract.edge_cases), "");
  lines.push("### Freedom", "", list(doc.contract.freedom), "");
  if (doc.contract.randomness) lines.push("### Randomness", "", doc.contract.randomness, "");
  if (doc.contract.accuracy) lines.push("### Accuracy", "", doc.contract.accuracy, "");
  if (doc.contract.concurrency) lines.push("### Concurrency", "", doc.contract.concurrency, "");
  if (doc.contract.persistence) lines.push("### Persistence", "", doc.contract.persistence, "");
  if (parameters.length > 0) {
    lines.push("## Parameters", "");
    for (const parameter of parameters) {
      const bounds = [
        parameter.min !== undefined
          ? `min ${parameter.min}${parameter.min_open ? " (open)" : ""}`
          : "",
        parameter.max !== undefined
          ? `max ${parameter.max}${parameter.max_open ? " (open)" : ""}`
          : "",
      ].filter(Boolean);
      lines.push(`### ${parameter.id}`, "");
      lines.push(
        `- Type: ${parameter.type}${bounds.length ? `; ${bounds.join("; ")}` : ""}${parameter.default !== undefined ? `; default ${String(parameter.default)}` : ""}`,
      );
      lines.push(`- Meaning: ${parameter.meaning}`);
      if (parameter.choices?.length) lines.push(`- Choices: ${parameter.choices.join(", ")}`);
      if (parameter.guidance) lines.push(`- Guidance: ${parameter.guidance}`);
      lines.push("");
    }
  }
  lines.push("## Method", "");
  lines.push("### State", "", doc.method.state, "");
  lines.push("### Steps", "", doc.method.steps, "");
  lines.push("### Correctness", "", doc.method.correctness, "");
  lines.push("### Pitfalls", "", list(doc.method.pitfalls), "");
  if (doc.method.optimizations?.length)
    lines.push("### Optimizations", "", list(doc.method.optimizations), "");
  if (doc.method.implementation_notes?.length)
    lines.push("### Implementation notes", "", list(doc.method.implementation_notes), "");
  if (doc.method.example) lines.push("### Example", "", doc.method.example, "");
  lines.push("### Invariants", "");
  for (const invariant of doc.invariants)
    lines.push(`- **${invariant.id}** (${invariant.when}): ${invariant.statement}`);
  lines.push("", "### Operations", "");
  for (const operation of doc.operations) {
    lines.push(
      `- **${operation.id}**: ${operation.behavior} Invariants: ${operation.invariants.join(", ")}.`,
    );
    if (operation.steps) lines.push(`  Steps: ${operation.steps}`);
  }
  lines.push("", "## Complexity", "");
  lines.push(`- Symbols: ${doc.complexity.symbols.join("; ")}`);
  lines.push(`- Model: ${doc.complexity.model}`);
  lines.push(`- Space: ${doc.complexity.space}`);
  lines.push(`- Reason: ${doc.complexity.reason}`, "");
  lines.push("## Costs", "");
  for (const cost of doc.costs) {
    lines.push(`### ${cost.operation}`, "");
    lines.push(`- Worst: ${cost.worst}`);
    lines.push(`- Typical: ${cost.typical}`);
    if (cost.best) lines.push(`- Best: ${cost.best}`);
    if (cost.expected) lines.push(`- Expected: ${cost.expected}`);
    if (cost.amortized) lines.push(`- Amortized: ${cost.amortized}`);
    if (cost.auxiliary) lines.push(`- Auxiliary: ${cost.auxiliary}`);
    if (cost.io) lines.push(`- I/O: ${cost.io}`);
    lines.push("");
  }
  lines.push("## Practical performance", "");
  for (const scenario of doc.performance) {
    lines.push(`### ${scenario.id} (${scenario.operation}, ${scenario.basis})`, "");
    lines.push(`- Workload: ${scenario.workload}`);
    lines.push(`- Environment: ${scenario.environment}`);
    lines.push(`- Expectation: ${scenario.expectation}`);
    lines.push(`- Bottlenecks: ${scenario.bottlenecks.join(" ")}`);
    lines.push(`- Sensitivity: ${scenario.sensitivity}`);
    lines.push(`- Comparison: ${scenario.comparison}`);
    lines.push(`- Evidence: ${scenario.evidence}`);
    lines.push(`- Limitations: ${scenario.limitations}`);
    if (scenario.implementation) lines.push(`- Implementation: ${scenario.implementation}`);
    if (scenario.protocol) lines.push(`- Protocol: ${scenario.protocol}`);
    if (scenario.runs !== undefined) lines.push(`- Runs: ${scenario.runs}`);
    if (scenario.date) lines.push(`- Date: ${scenario.date}`);
    const scenarioObservations = observations.filter(
      (observation) => observation.scenario === scenario.id,
    );
    if (scenario.basis !== "judgment" && scenarioObservations.length > 0) {
      lines.push(
        "",
        "| Metric | Statistic | Value | Unit | Scope | Samples |",
        "| --- | --- | --- | --- | --- | --- |",
      );
      for (const observation of scenarioObservations) {
        const value =
          observation.statistic === "range"
            ? `${observation.low}–${observation.high}`
            : String(observation.value);
        lines.push(
          `| ${observation.metric} | ${observation.statistic} | ${value} | ${observation.unit} | ${observation.scope} | ${observation.samples ?? "unspecified"} |`,
        );
      }
      lines.push("");
    }
  }
  lines.push("## Verification", "");
  for (const check of doc.checks) {
    lines.push(`### ${check.id} (${check.kind})`, "");
    lines.push(`- Operations: ${check.operations.join(", ")}`);
    lines.push(`- Procedure: ${check.procedure}`);
    lines.push(`- Acceptance: ${check.acceptance}`);
    if (check.cases?.length) lines.push(`- Cases: ${check.cases.join(", ")}`);
    if (check.seed !== undefined) lines.push(`- Seed: ${check.seed}`);
    lines.push("");
  }
  if (cases.length > 0) {
    lines.push(
      "### Cases",
      "",
      "| Case | Operation | Input | Expected or error |",
      "| --- | --- | --- | --- |",
    );
    for (const item of cases) {
      lines.push(
        `| ${item.id} | ${item.operation} | \`${item.input.replaceAll("|", "\\|")}\` | ${item.error ? `error: ${item.error}` : `\`${(item.expected ?? "").replaceAll("|", "\\|")}\``} |`,
      );
    }
    lines.push("");
  }
  if (sources.length > 0) {
    lines.push("## Sources", "");
    for (const source of sources) {
      lines.push(
        `- **${source.id}** (${source.kind}): ${source.authors?.join(", ") ? `${source.authors.join(", ")}. ` : ""}${source.title}. ${source.year ? `${source.year}. ` : ""}${source.locator}.${source.note ? ` ${source.note}` : ""}`,
      );
    }
    lines.push("");
  }
  if (reviews.length > 0) {
    lines.push("## Reviews", "");
    for (const review of reviews) {
      lines.push(
        `- **${review.id}** ${review.kind} by ${review.reviewer} on ${review.date}: ${review.result}${review.independent ? " (independent)" : ""}. ${review.report}`,
      );
    }
    lines.push("");
  }
  lines.push("## Release history", "");
  lines.push(
    `All releases of this algorithm remain available from https://algspec.org/specs/${release.id}/ .`,
  );
  lines.push("");
  lines.push(`[^original]: Original TOML: ${release.canonicalUrl} . SHA-256: ${release.sha256}.`);
  lines.push("");
  return lines.join("\n");
}

const GLOBAL_HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
`;

// Static Pages rules can attach no-store to a missing alias 404, but redirects are evaluated before headers.
// A recommendation therefore always uses the exact-lookup Worker so its 302 carries Cache-Control: no-store.
export function buildHeaders(
  snapshot: Snapshot,
  useWorker: boolean,
): { content: string; ruleCount: number } {
  const lines: string[] = [GLOBAL_HEADERS.trimEnd()];
  let ruleCount = 1;
  if (!useWorker) {
    for (const catalog of [...snapshot.catalog].sort((a, b) => a.id.localeCompare(b.id, "en"))) {
      lines.push("");
      lines.push(catalog.aliasPath);
      lines.push("  Cache-Control: no-store");
      ruleCount += 1;
    }
    for (const release of [...snapshot.releases].sort(
      (a, b) =>
        a.id.localeCompare(b.id, "en") ||
        a.version.localeCompare(b.version, "en", { numeric: true }),
    )) {
      lines.push("");
      lines.push(release.tomlPath);
      lines.push(`  Content-Type: application/toml`);
      lines.push(`  Content-Disposition: attachment; filename="${release.fileName}"`);
      lines.push("  Cache-Control: public, max-age=31536000, immutable");
      ruleCount += 1;
    }
  }
  return { content: lines.join("\n") + "\n", ruleCount };
}

export const HEADER_RULE_LIMIT = 100;

export function headerRuleCount(snapshot: Snapshot): number {
  return snapshot.releases.length + snapshot.catalog.length + 1;
}

export function requiresWorker(snapshot: Snapshot): boolean {
  return (
    snapshot.catalog.some((catalog) => catalog.aliasTarget !== null) ||
    headerRuleCount(snapshot) > HEADER_RULE_LIMIT
  );
}

export function buildWorkerScript(snapshot: Snapshot): string {
  const aliases: Record<string, string> = {};
  const pinned: Record<string, { fileName: string }> = {};
  for (const catalog of snapshot.catalog) {
    if (catalog.aliasTarget) aliases[catalog.aliasPath] = catalog.aliasTarget;
  }
  for (const release of snapshot.releases) {
    pinned[release.tomlPath] = { fileName: release.fileName };
  }
  return `// Generated by scripts/prepare-specs.ts from the validated snapshot. Do not edit.
// Handles exact /specs/*.toml aliases and pinned release headers; other requests use the static asset binding.
const ALIASES = new Map(Object.entries(${JSON.stringify(aliases)}));
const PINNED = new Map(Object.entries(${JSON.stringify(pinned)}));

function plain(status, message) {
  return new Response(message + "\\n", {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (ALIASES.has(path)) {
      const target = ALIASES.get(path);
      if (!target) return plain(404, "No current recommendation exists for this algorithm.");
      return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
    }
    if (PINNED.has(path)) {
      const assetResponse = await env.ASSETS.fetch(request);
      if (!assetResponse.ok) return assetResponse;
      const meta = PINNED.get(path);
      const headers = new Headers(assetResponse.headers);
      headers.set("Content-Type", "application/toml");
      headers.set("Content-Disposition", 'attachment; filename="' + meta.fileName + '"');
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
      return new Response(request.method === "HEAD" ? null : assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }
    if (path.startsWith("/specs/") && path.endsWith(".toml")) return plain(404, "No such specification download.");
    return env.ASSETS.fetch(request);
  },
};
`;
}

export function releaseHasCases(release: SnapshotRelease): boolean {
  return (release.document.cases?.length ?? 0) > 0;
}

export function allDocumentIds(document: SpecDocument): string[] {
  return [
    "release-identity",
    "notices",
    "downloads",
    "assessment",
    "practical-performance",
    "contract",
    "method",
    "verification",
    "evidence",
    "history",
    "return-path",
  ].filter((id) => !(id === "notices" && document.spec.status !== "withdrawn"));
}
