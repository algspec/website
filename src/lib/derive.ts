// Derives search, machine API, Markdown, fixture and hosting-rule artifacts from the validated snapshot.
// Not responsible for writing files, running Astro or modifying validated release data.
// Called by scripts/prepare-specs.ts after the validator produces snapshot.json.
import type {
  CatalogRecord,
  SearchIndex,
  SearchRecord,
  Snapshot,
  SnapshotRelease,
} from "./types.ts";

export function evidenceBasis(release: SnapshotRelease): SearchRecord["evidenceBasis"] {
  if ((release.format === "1.3" || release.format === "1.4") && release.status === "published")
    return "ai-tested";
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
  const compareIds = (left: string, right: string): number =>
    left < right ? -1 : left > right ? 1 : 0;
  for (const catalog of [...snapshot.catalog].sort((a, b) => compareIds(a.id, b.id))) {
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
        resolvedTasks: [],
        taskLabels: [],
        taskPhrases: [],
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
        supersession: "unknown",
        discoveryProblems: [],
        searchTerms: [],
        commonApplications: [],
        selectionAdvice: "",
        assessmentText: "",
        capabilities: {},
        searchFields: {
          title: catalog.id,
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
    const resolvedTasks = source.resolvedTasks ?? [
      ...new Set(classification.tasks.map((task) => snapshot.taskSynonyms[task] ?? task)),
    ];
    const taskRecords = resolvedTasks
      .map(
        (taskId) =>
          snapshot.tasks.find((task) => task.id === taskId) ??
          snapshot.taxonomy.terms.find((term) => term.dimension === "task" && term.key === taskId),
      )
      .filter((item): item is NonNullable<typeof item> => item !== undefined);
    const taskLabels = taskRecords.map((task) => task.label);
    const taskPhrases = [
      ...new Set(
        taskRecords.flatMap((task) => [
          ...(task.phrases ?? []),
          ...("synonyms" in task ? (task.synonyms ?? []) : []),
        ]),
      ),
    ];
    const discoveryProblems = [...(doc.discovery?.problems ?? [])];
    const searchTerms = [
      ...new Set([
        ...(doc.discovery?.search_terms ?? []),
        ...snapshot.taxonomy.capabilities
          .filter((item) => Object.hasOwn(doc.capabilities ?? {}, item.key))
          .flatMap((item) => item.phrases ?? []),
      ]),
    ];
    const commonApplications = [...(doc.discovery?.common_applications ?? [])];
    const selectionAdvice = assessment.selection_advice ?? "";
    const assessmentText = [
      ...assessment.applications,
      ...assessment.strengths,
      ...assessment.drawbacks,
      ...assessment.avoid,
      ...assessment.failure_modes,
      assessment.difficulty_reason,
      assessment.portability ?? "",
      assessment.maintenance ?? "",
    ]
      .filter((value) => typeof value === "string" && value.trim().length > 0)
      .join(" ");
    records.push({
      id: catalog.id,
      title: source.title,
      aliases: classification.aliases ?? [],
      version,
      format: source.format,
      selected,
      recommendation: catalog.recommendation,
      status,
      effectiveStatus: reviewStatus,
      evidenceBasis: evidenceBasis(source),
      kind: classification.kind,
      summary: doc.spec.summary,
      problem: discoveryProblems[0] ?? doc.spec.summary,
      condition,
      drawback,
      domains: classification.domains,
      tasks: classification.tasks,
      resolvedTasks,
      taskLabels,
      taskPhrases,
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
      supersession: assessment.supersession,
      discoveryProblems,
      searchTerms,
      commonApplications,
      selectionAdvice,
      assessmentText,
      capabilities: doc.capabilities ?? {},
      searchFields: {
        title: source.title,
        aliases: classification.aliases ?? [],
        tasks: [...new Set([...classification.tasks, ...resolvedTasks, ...taskLabels])],
        taskPhrases,
        problems: discoveryProblems,
        searchTerms: [...new Set([...searchTerms, ...(doc.discovery?.search_terms ?? [])])],
        techniques: classification.techniques,
        domains: classification.domains,
        summary: doc.spec.summary,
        applications: [...commonApplications, ...assessment.applications],
        selectionAdvice,
        assessmentText,
      },
    });
  }
  return records;
}

export function buildSearchIndex(snapshot: Snapshot): SearchIndex {
  return {
    schemaVersion: 2,
    snapshot: snapshot.snapshot,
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
        if (release.format === "1.3" || release.format === "1.4") {
          base.independent_ai_review = release.document.spec.independent_ai_review ?? "";
          base.human_review = release.document.spec.human_review ?? "";
        }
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
        difficulty: doc?.assessment.implementation ?? null,
        discoveryMetadata: doc?.discovery ?? null,
        capabilities: doc?.capabilities ?? null,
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
    snapshot: snapshot.snapshot,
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
    snapshot: snapshot.snapshot,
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
      ...(release.format === "1.3" || release.format === "1.4"
        ? {
            independent_ai_review: release.document.spec.independent_ai_review ?? "",
            human_review: release.document.spec.human_review ?? "",
          }
        : {}),
      canonicalUrl: release.canonicalUrl,
      pagePath: release.releasePagePath,
      exactDownloadPath: release.tomlPath,
      bytes: release.bytes,
      sha256: release.sha256,
      sourcePath: release.sourcePath,
      resolvedTasks: release.resolvedTasks,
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
  lines.push(`- Format: [${release.format}](${release.formatUrl || snapshot.format.url})`);
  if (release.format === "1.3" || release.format === "1.4") {
    const statusLabel =
      release.effectiveStatus === "published"
        ? "Published · AI tested"
        : release.effectiveStatus === "draft"
          ? "Draft · Ready to use"
          : "Withdrawn";
    lines.push(
      `- Status: ${statusLabel}${release.effectiveStatus !== release.status ? ` (stored status: ${release.status})` : ""}; effective status: ${release.effectiveStatus}`,
    );
  } else {
    lines.push(`- Status: ${release.status}; effective status: ${release.effectiveStatus}`);
  }
  if (release.format === "1.3" || release.format === "1.4") {
    lines.push(`- Independent AI review: ${doc.spec.independent_ai_review || "Not recorded"}`);
    lines.push(`- Human review: ${doc.spec.human_review || "Not recorded"}`);
  }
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
  if (doc.discovery) {
    lines.push("", "### Discovery");
    if (doc.discovery.problems?.length)
      lines.push(`- Problems: ${doc.discovery.problems.join("; ")}`);
    if (doc.discovery.search_terms?.length)
      lines.push(`- Search terms: ${doc.discovery.search_terms.join("; ")}`);
    if (doc.discovery.common_applications?.length)
      lines.push(`- Common applications: ${doc.discovery.common_applications.join("; ")}`);
  }
  if (doc.capabilities && Object.keys(doc.capabilities).length > 0) {
    lines.push("", "### Capabilities");
    for (const [key, value] of Object.entries(doc.capabilities))
      lines.push(`- ${key}: ${value ? "Yes" : "No"}`);
  }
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
  if (doc.randomness) {
    const profile = doc.randomness;
    lines.push(
      "### Randomness profile",
      "",
      `- Result correctness: ${profile.result_correctness}`,
      `- Randomness phase: ${profile.randomness_phase.join(", ")}`,
      `- Runtime guarantee: ${profile.runtime_guarantee}`,
      `- Space guarantee: ${profile.space_guarantee}`,
      `- Failure detection: ${profile.failure_detection}`,
      `- Failure recovery: ${profile.failure_recovery.join(", ")}`,
      `- Reproducibility: ${profile.reproducibility}`,
      `- Error configurability: ${profile.error_configurability}`,
      "",
    );
  }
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

export interface DiscoveryIndexes {
  catalog: Record<string, unknown>;
  relationships: Record<string, unknown>;
  tasks: Record<string, unknown>;
  taxonomy: Record<string, unknown>;
}

function compareNumericVersions(left: string, right: string): number {
  const a = left.split(".").map((part) => BigInt(part));
  const b = right.split(".").map((part) => BigInt(part));
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const av = a[index] ?? 0n;
    const bv = b[index] ?? 0n;
    if (av !== bv) return av < bv ? -1 : 1;
  }
  return left < right ? -1 : left > right ? 1 : 0;
}

function ascii(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function buildDiscoveryIndexes(snapshot: Snapshot): DiscoveryIndexes {
  const methodIds = [
    ...new Set([
      ...snapshot.catalog.map((record) => record.id),
      ...snapshot.releases.map((r) => r.id),
    ]),
  ].sort(ascii);
  const catalogItems = methodIds.map((id) => {
    const catalog = snapshot.catalog.find((record) => record.id === id) ?? null;
    const releases = snapshot.releases
      .filter((release) => release.id === id)
      .sort((left, right) => compareNumericVersions(left.version, right.version));
    const recommended =
      catalog?.recommendedVersion != null
        ? (releases.find((release) => release.version === catalog.recommendedVersion) ?? null)
        : null;
    const titleSource = recommended ?? releases[releases.length - 1] ?? null;
    const item: Record<string, unknown> = {
      id,
      title: titleSource?.title ?? id,
      page: `/specs/${id}/`,
      releases: releases.map((release) => ({
        version: release.version,
        format: release.format,
        status: release.status,
        withdrawn:
          release.effectiveStatus === "withdrawn" ||
          release.notices.some((notice) => notice.severity === "withdrawn"),
        ...(release.format === "1.3" || release.format === "1.4"
          ? {
              independent_ai_review: release.document.spec.independent_ai_review ?? "",
              human_review: release.document.spec.human_review ?? "",
            }
          : {}),
        page: release.releasePagePath,
        download: release.tomlPath,
      })),
    };
    if (recommended) {
      item.recommended = recommended.version;
      item.summary = recommended.document.spec.summary;
      item.classification = recommended.document.classification;
      if (
        recommended.document.discovery &&
        Object.keys(recommended.document.discovery).length > 0
      ) {
        item.discovery = recommended.document.discovery;
      }
      if (
        recommended.document.capabilities &&
        Object.keys(recommended.document.capabilities).length > 0
      ) {
        item.capabilities = recommended.document.capabilities;
      }
      if (recommended.document.randomness) {
        item.randomness = recommended.document.randomness;
      }
    }
    return item;
  });

  const relationshipItems = [...snapshot.relationships]
    .sort(
      (left, right) =>
        ascii(left.from, right.from) ||
        ascii(left.kind, right.kind) ||
        ascii(left.to, right.to) ||
        ascii(left.to_version ?? "", right.to_version ?? "") ||
        ascii(left.origin, right.origin),
    )
    .map((edge) => {
      const item: Record<string, unknown> = {
        from: edge.from,
        from_version: edge.from_version,
        kind: edge.kind,
        to: edge.to,
        reason: edge.reason,
        origin: edge.origin,
      };
      if (edge.to_version) item.to_version = edge.to_version;
      if (edge.conditions) item.conditions = edge.conditions;
      if (edge.sources) item.sources = [...edge.sources];
      return item;
    });

  const taskItems = [...snapshot.tasks]
    .sort((left, right) => ascii(left.id, right.id))
    .map((task) => {
      const item: Record<string, unknown> = {
        id: task.id,
        label: task.label,
        page: `/tasks/${task.id}/`,
        entries: [...task.entries].sort(ascii),
        capabilities: [...task.capabilities].sort(ascii),
        definition: task.definition,
        synonyms: [...task.synonyms],
        phrases: [...task.phrases],
      };
      if (task.provisional) item.provisional = true;
      return item;
    });

  const taxonomyItems = [
    ...snapshot.taxonomy.terms.map((term) => {
      const item: Record<string, unknown> = {
        dimension: term.dimension,
        key: term.key,
        label: term.label,
        definition: term.definition,
        synonyms: [...term.synonyms],
        phrases: [...term.phrases],
      };
      if (term.provisional) item.provisional = true;
      return item;
    }),
    ...snapshot.taxonomy.capabilities.map((capability) => ({
      dimension: "capability",
      key: capability.key,
      label: capability.label,
      definition: capability.definition,
      synonyms: [...capability.synonyms],
      phrases: [...capability.phrases],
      tasks: [...(capability.tasks ?? [])].sort(ascii),
    })),
  ].sort(
    (left, right) =>
      ascii(String(left.dimension), String(right.dimension)) ||
      ascii(String(left.key), String(right.key)),
  );

  return {
    catalog: { schema: "1.0", snapshot: snapshot.snapshot, items: catalogItems },
    relationships: {
      schema: "1.0",
      snapshot: snapshot.snapshot,
      items: relationshipItems,
    },
    tasks: { schema: "1.0", snapshot: snapshot.snapshot, items: taskItems },
    taxonomy: { schema: "1.0", snapshot: snapshot.snapshot, items: taxonomyItems },
  };
}

export interface TaskCandidate {
  release: SnapshotRelease;
  recommendation: "recommended" | "preview" | "none";
}

export function selectedTaskCandidates(snapshot: Snapshot, taskId: string): TaskCandidate[] {
  const canonical = snapshot.taskSynonyms[taskId] ?? taskId;
  const candidates: TaskCandidate[] = [];
  for (const catalog of snapshot.catalog) {
    const release =
      catalog.selectedVersion !== null
        ? (snapshot.releases.find(
            (item) => item.id === catalog.id && item.version === catalog.selectedVersion,
          ) ?? null)
        : null;
    if (!release) continue;
    const tasks = release.resolvedTasks ?? [];
    if (!tasks.includes(canonical)) continue;
    candidates.push({ release, recommendation: catalog.recommendation });
  }
  return candidates.sort(
    (left, right) =>
      (right.recommendation === "recommended" ? 1 : 0) -
        (left.recommendation === "recommended" ? 1 : 0) || ascii(left.release.id, right.release.id),
  );
}

// A current URL must never silently stand in for selected draft versions.
export function taskComparison(candidates: TaskCandidate[]) {
  if (candidates.length < 2) return null;
  const chosen = candidates.slice(0, 4);
  const ids = chosen.map(({ release }) => release.id).sort(ascii);
  const hasDrafts = chosen.some((item) => item.recommendation !== "recommended");
  const keys = new URLSearchParams();
  chosen.forEach(({ release }, index) =>
    keys.set("abcd".charAt(index), `${release.id}@${release.version}`),
  );
  return {
    ids,
    hasDrafts,
    path: hasDrafts ? `/compare/?${keys}` : `/compare/${ids.join("/")}/`,
  };
}

export function curatedComparisons(snapshot: Snapshot) {
  const seen = new Set<string>();
  return [...snapshot.tasks]
    .sort((a, b) => ascii(a.id, b.id))
    .flatMap((task) => {
      const comparison = taskComparison(selectedTaskCandidates(snapshot, task.id));
      if (!comparison || seen.has(comparison.path)) return [];
      seen.add(comparison.path);
      return [{ taskId: task.id, taskLabel: task.label, ...comparison }];
    });
}

export function buildCatalogChangeReport(
  previous: Snapshot | null,
  current: Snapshot,
): Record<string, unknown> {
  const previousRecommendations = new Map(
    (previous?.catalog ?? []).map((record) => [record.id, record.recommendedVersion]),
  );
  const currentRecommendations = new Map(
    current.catalog.map((record) => [record.id, record.recommendedVersion]),
  );
  const recommendationChanges: Array<Record<string, unknown>> = [];
  for (const id of [
    ...new Set([...previousRecommendations.keys(), ...currentRecommendations.keys()]),
  ].sort(ascii)) {
    const before = previousRecommendations.get(id) ?? null;
    const after = currentRecommendations.get(id) ?? null;
    if (before !== after) recommendationChanges.push({ id, before, after });
  }
  const edgeKey = (edge: Snapshot["relationships"][number]): string =>
    `${edge.from}@${edge.from_version}>${edge.kind}>${edge.to}${edge.to_version ? `@${edge.to_version}` : ""}:${edge.origin}`;
  const previousEdges = new Set((previous?.relationships ?? []).map(edgeKey));
  const currentEdges = new Set(current.relationships.map(edgeKey));
  const addedEdges = [...currentEdges].filter((key) => !previousEdges.has(key)).sort(ascii);
  const removedEdges = [...previousEdges].filter((key) => !currentEdges.has(key)).sort(ascii);
  const taskKey = (task: Snapshot["tasks"][number]): string =>
    `${task.id}:${task.entries.join(",")}`;
  const previousTasks = new Map((previous?.tasks ?? []).map((task) => [task.id, task]));
  const currentTasks = new Map(current.tasks.map((task) => [task.id, task]));
  const taskChanges: Array<Record<string, unknown>> = [];
  for (const id of [...new Set([...previousTasks.keys(), ...currentTasks.keys()])].sort(ascii)) {
    const before = previousTasks.get(id);
    const after = currentTasks.get(id);
    if (!before && after) taskChanges.push({ task: id, change: "created", entries: after.entries });
    else if (before && !after)
      taskChanges.push({ task: id, change: "removed", entries: before.entries });
    else if (before && after && taskKey(before) !== taskKey(after))
      taskChanges.push({
        task: id,
        change: "membership",
        before: before.entries,
        after: after.entries,
      });
  }
  const affectedPages = new Set<string>();
  for (const change of recommendationChanges) {
    const id = String(change.id);
    affectedPages.add(`/specs/${id}/`);
    affectedPages.add(`/specs/${id}.toml`);
  }
  for (const key of [...addedEdges, ...removedEdges]) {
    const source = key.split("@")[0];
    const rest = key.split(">");
    const target = rest[2]?.split(":")[0]?.split("@")[0];
    if (source) affectedPages.add(`/specs/${source}/`);
    if (target) affectedPages.add(`/specs/${target}/`);
  }
  for (const change of taskChanges) affectedPages.add(`/tasks/${String(change.task)}/`);
  const reports = current.reports;
  return {
    snapshot: current.snapshot,
    previousSnapshot: previous?.snapshot ?? null,
    specsCommit: current.specsCommit,
    recommendationChanges,
    addedEdges,
    removedEdges,
    taskChanges,
    unresolvedNames: reports.unresolvedNames,
    vocabularyRequests: reports.duplicateVocabularyProposals,
    remainingHistoricalEntries: reports.historicalReleases,
    methodsWithoutLinks: reports.methodsWithoutLinks,
    stalePins: reports.stalePins,
    withdrawnTargets: reports.withdrawnTargets,
    unlinkedProseMatches: reports.unlinkedProseMatches,
    missingExamples: reports.missingExamples,
    affectedPages: [...affectedPages].sort(ascii),
  };
}

const GLOBAL_HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
`;

export const HEADER_RULE_LIMIT = 100;

export function buildHeaders(
  snapshot: Snapshot,
  _useWorker = true,
): { content: string; ruleCount: number } {
  void snapshot;
  return {
    content: `${GLOBAL_HEADERS}
`,
    ruleCount: 1,
  };
}

export function headerRuleCount(snapshot: Snapshot): number {
  void snapshot;
  return 1;
}

export function requiresWorker(snapshot: Snapshot): boolean {
  void snapshot;
  return true;
}

export function buildWorkerScript(
  snapshot: Snapshot,
  editionRedirects: Readonly<Record<string, string>>,
): string {
  const aliases: Record<string, string | null> = {};
  for (const catalog of snapshot.catalog) aliases[catalog.aliasPath] = catalog.aliasTarget;
  const pinned: Record<string, { fileName: string }> = {};
  for (const release of snapshot.releases) {
    pinned[release.tomlPath] = { fileName: release.fileName };
  }
  const taskRedirects: Record<string, string> = {};
  for (const [synonym, preferred] of Object.entries(snapshot.taskSynonyms)) {
    taskRedirects[`/tasks/${synonym}/`] = `/tasks/${preferred}/`;
  }
  const methods = [
    ...new Set([
      ...snapshot.catalog.map((record) => record.id),
      ...snapshot.releases.map((r) => r.id),
    ]),
  ].sort(ascii);
  const taskLabels: Record<string, string> = {};
  const taskPages: Record<string, string> = {};
  for (const task of snapshot.tasks) {
    taskLabels[task.id] = task.label;
    taskPages[task.id] = `/tasks/${task.id}/`;
  }
  const capabilities: Record<string, { label: string; definition: string; tasks: string[] }> = {};
  for (const item of snapshot.taxonomy.capabilities) {
    capabilities[item.key] = {
      label: item.label,
      definition: item.definition,
      tasks: item.tasks ?? [],
    };
  }
  const data = {
    snapshot: snapshot.snapshot,
    aliases,
    pinned,
    redirects: { ...taskRedirects, ...editionRedirects },
    methods,
    taskLabels,
    taskPages,
    capabilities,
  };
  return `// Generated by scripts/prepare-specs.ts from the validated snapshot. Do not edit.
// Serves exact TOML routes, task and edition redirects and current comparison routes; everything else uses static assets.
const DATA = ${JSON.stringify(data)};
const ALIASES = new Map(Object.entries(DATA.aliases));
const PINNED = new Map(Object.entries(DATA.pinned));
const REDIRECTS = new Map(Object.entries(DATA.redirects));
const METHOD_IDS = new Set(DATA.methods);
const TASK_LABELS = DATA.taskLabels;
const TASK_PAGES = DATA.taskPages;
const CAPABILITIES = DATA.capabilities;
const SNAPSHOT = DATA.snapshot;
const CSS_HREF = "__COMPARE_CSS_HREF__";
const ID_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function plain(status, message, extra = {}) {
  return new Response(message + "\\n", {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

function page(title, description, canonicalPath, body, noindex = false) {
  const canonical = "https://algspec.org" + canonicalPath;
  return \`<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>\${esc(title)}</title>
<meta name="description" content="\${esc(description)}">
<meta name="algspec-snapshot" content="\${esc(SNAPSHOT)}">
<link rel="canonical" href="\${esc(canonical)}">
\${noindex ? '<meta name="robots" content="noindex">' : ""}
<meta name="theme-color" content="#FDF5E6">
<link rel="stylesheet" href="\${CSS_HREF}">
<script>(function(){var t="light";try{var s=window.localStorage.getItem("theme");if(s==="light"||s==="dark")t=s;else if(window.matchMedia("(prefers-color-scheme: dark)").matches)t="dark";}catch(e){if(window.matchMedia("(prefers-color-scheme: dark)").matches)t="dark";}document.documentElement.setAttribute("data-theme",t);document.documentElement.classList.toggle("dark",t==="dark");})();</script>
</head>
<body>
<a class="skip-link" href="#main-content">Skip to main content</a>
<header class="site-header"><div class="site-header__inner app-layout">
<a class="brand" href="/" aria-label="AlgSpec"><span>AlgSpec</span></a>
<nav aria-label="Primary"><ul class="nav-list"><li><a class="nav-link" href="/specs/">Browse</a></li><li><a class="nav-link" href="/compare/" aria-current="page">Compare</a></li><li><a class="nav-link" href="/contribute/">Contribute</a></li><li><a class="nav-link" href="/formats/latest/">Format</a></li><li><a class="nav-link" href="/agents/">AI Agents</a></li><li><a class="nav-link" href="/specs/#search">Search</a></li></ul></nav>
<button id="theme-btn" class="focus-outline nav-link" type="button" aria-label="Switch theme">Theme</button>
</div></header>
<main id="main-content" tabindex="-1" class="app-layout-compare">
<div class="compare-intro"><p class="small"><a href="/">Home</a> · <a href="/specs/">Browse specifications</a> · <a href="/tasks/">Browse by problem</a> · <a href="/compare/">Compare chooser</a></p></div>
\${body}
</main>
<footer class="site-footer"><div class="app-layout"><nav aria-label="Footer"><ul class="footer-links"><li><a href="/about/">About</a></li><li><a href="/agents/">AI Agent Integration</a></li><li><a href="/editorial-policy/">Editorial policy</a></li><li><a href="/corrections/">Corrections</a></li><li><a href="/contact/">Contact</a></li><li><a href="/licensing/">Licensing</a></li><li><a href="/privacy/">Privacy</a></li><li><a href="/rss.xml">Updates feed</a></li></ul></nav><p class="footer-note">Snapshot <code>\${esc(SNAPSHOT.slice(0, 12))}</code>.</p></div></footer>
<script>(function(){var b=document.getElementById("theme-btn");if(!b)return;function r(){var d=document.documentElement.getAttribute("data-theme")==="dark";b.setAttribute("aria-pressed",d?"true":"false");b.textContent=d?"Light":"Dark";}b.addEventListener("click",function(){var next=document.documentElement.getAttribute("data-theme")==="dark"?"light":"dark";document.documentElement.setAttribute("data-theme",next);document.documentElement.classList.toggle("dark",next==="dark");try{localStorage.setItem("theme",next);}catch(e){}r();});r();})();</script>
</body></html>\`;
}

function list(items, empty = "Unspecified") {
  if (!Array.isArray(items) || items.length === 0) return \`<p class="small muted">\${esc(empty)}</p>\`;
  return "<ul class=\\"small\\">" + items.map((item) => "<li>" + esc(item) + "</li>").join("") + "</ul>";
}

function block(label, text, fallback = "Unspecified") {
  if (!text) return \`<p class="small"><strong>\${esc(label)}:</strong> <span class="muted">\${esc(fallback)}</span></p>\`;
  return \`<p class="small"><strong>\${esc(label)}:</strong> \${esc(text)}</p>\`;
}

function certainty(value) {
  if (value === "unknown") return "Unknown — the history was not established";
  if (value === "none-known") return "None known — investigated with no successor found";
  if (value === "partial") return "Partial — newer method preferred for named workloads";
  if (value === "general") return "General — newer method preferred across ordinary workloads";
  return String(value ?? "Unspecified");
}

function stateLabel(state) {
  if (state === "yes") return "Yes";
  if (state === "no") return "No";
  if (state === "unknown") return "Unknown";
  if (state === "unavailable") return "Unavailable";
  return "Inapplicable";
}

function releaseStatusLabel(release) {
  if (release.format !== "1.3" && release.format !== "1.4") {
    return release.effectiveStatus !== release.status
      ? release.effectiveStatus + " (stored status: " + release.status + ")"
      : release.effectiveStatus;
  }
  const base =
    release.effectiveStatus === "published"
      ? "Published · AI tested"
      : release.effectiveStatus === "draft"
        ? "Draft · Ready to use"
        : release.effectiveStatus;
  return release.effectiveStatus !== release.status
    ? base + " (stored status: " + release.status + ")"
    : base;
}

function renderColumnHead(column) {
  const release = column.release;
  const title = release
    ? \`<a href="\${esc(release.releasePagePath)}">\${esc(column.title)}</a>\`
    : esc(column.title);
  let html = "<th scope=\\"col\\">" + title;
  if (release) {
    html += \`<span class="release-label">Version \${esc(release.version)} · \${esc(releaseStatusLabel(release))}</span>\`;
    html += \`<span class="release-label">Status: \${esc(releaseStatusLabel(release))} · Updated \${esc(release.updated)}</span>\`;
    html += \`<span class="release-label">Format \${esc(release.format)} · License \${esc(release.license)}</span>\`;
    html += \`<span class="release-label"><a href="\${esc(release.releasePagePath)}">Exact release page</a> · <a href="\${esc(release.tomlPath)}">Download \${esc(release.id)}-\${esc(release.version)}.toml</a></span>\`;
    if (Array.isArray(release.notices) && release.notices.length > 0) {
      html += \`<span class="release-label">\${release.notices.map((n) => esc(n.severity.toUpperCase() + ": " + n.reason)).join(" ")}</span>\`;
    }
  } else {
    html += \`<span class="release-label">No current recommendation</span>\`;
    html += \`<span class="release-label">\${esc(column.unavailableReason || "Unavailable")}</span>\`;
    html += \`<span class="release-label"><a href="\${esc(column.page)}">History and current status</a></span>\`;
  }
  return html + "</th>";
}

function cellSuitability(column) {
  const release = column.release;
  if (!release) return \`<p class="small muted">\${esc(column.unavailableReason || "No current recommendation.")}</p><p class="small"><a href="\${esc(column.page)}">Open current page and history</a></p>\`;
  const doc = release.document;
  const preconditions = doc.contract.preconditions;
  return block("Problem", doc.spec.summary) + list(doc.assessment.applications) + block("Selection advice", doc.assessment.selection_advice) + block("Preconditions", Array.isArray(preconditions) ? preconditions.join(" ") : "");
}

function cellDisqualifying(column) {
  const release = column.release;
  if (!release) return '<p class="small muted">Unavailable</p>';
  const a = release.document.assessment;
  return block("Avoid when", a.avoid.join(" ")) + block("Drawbacks", a.drawbacks.join(" ")) + block("Failure modes", a.failure_modes.join(" "));
}

function cellGuarantees(column) {
  const release = column.release;
  if (!release) return '<p class="small muted">Unavailable</p>';
  const c = release.document.contract;
  let html = block("Outputs", c.outputs) + list(c.postconditions);
  if (c.accuracy) html += block("Accuracy", c.accuracy);
  if (c.randomness) html += block("Randomness", c.randomness);
  if (c.concurrency) html += block("Concurrency", c.concurrency);
  if (c.persistence) html += block("Persistence", c.persistence);
  return html;
}

function cellImplementation(column) {
  const release = column.release;
  if (!release) return '<p class="small muted">Unavailable</p>';
  const a = release.document.assessment;
  return block("Difficulty", a.implementation) + block("Rationale", a.difficulty_reason);
}

function cellCosts(column) {
  const release = column.release;
  if (!release) return '<p class="small muted">Unavailable</p>';
  const doc = release.document;
  const costs = doc.costs || [];
  if (costs.length === 0) return '<p class="small muted">Unspecified</p>';
  let html = "";
  for (const cost of costs) {
    html += \`<p class="small"><strong>\${esc(cost.operation)}</strong></p><ul class="small">\`;
    html += \`<li>Worst: \${esc(cost.worst)}</li><li>Typical: \${esc(cost.typical)}</li><li>Amortized: \${esc(cost.amortized || "Unspecified")}</li>\`;
    if (cost.expected) html += \`<li>Expected: \${esc(cost.expected)}</li>\`;
    if (cost.auxiliary) html += \`<li>Auxiliary space: \${esc(cost.auxiliary)}</li>\`;
    if (cost.io) html += \`<li>I/O: \${esc(cost.io)}</li>\`;
    html += "</ul>";
  }
  return html;
}

function cellBottlenecks(column) {
  const release = column.release;
  if (!release) return '<p class="small muted">Unavailable</p>';
  const doc = release.document;
  const scenarios = doc.performance || [];
  if (scenarios.length === 0) return '<p class="small muted">Unspecified</p>';
  let html = "";
  for (const scenario of scenarios) {
    html += \`<div class="scenario"><p class="small"><strong>\${esc(scenario.operation)} / \${esc(scenario.id)} — \${esc(scenario.basis)} basis</strong></p>\`;
    html += block("Workload", scenario.workload) + block("Environment / hardware assumptions", scenario.environment) + block("Expectation", scenario.expectation) + block("Bottlenecks", scenario.bottlenecks.join(" ")) + block("Limitations", scenario.limitations);
    if (scenario.protocol) html += block("Protocol", scenario.protocol);
    if (scenario.runs !== undefined) html += block("Runs", String(scenario.runs));
    if (scenario.date) html += block("Date", scenario.date);
    if (scenario.implementation) html += block("Implementation", scenario.implementation);
    const observations = scenario.basis === "judgment" ? [] : (doc.observations || []).filter((item) => item.scenario === scenario.id);
    if (observations.length > 0) {
      html += '<ul class="small">';
      for (const ob of observations) {
        const value = ob.statistic === "range" ? (ob.low + "–" + ob.high) : String(ob.value);
        html += \`<li>\${esc(ob.metric)} (\${esc(ob.unit)}), \${esc(ob.statistic)}: \${esc(value)}; samples \${esc(ob.samples ?? "unspecified")}; scope \${esc(ob.scope)}</li>\`;
      }
      html += "</ul>";
    }
    html += "</div>";
  }
  return html;
}

function cellEvidence(column) {
  const release = column.release;
  if (!release) return '<p class="small muted">Unavailable</p>';
  const doc = release.document;
  let html = block("Status", releaseStatusLabel(release));
  if ((release.format === "1.3" || release.format === "1.4")) {
    html += block("Independent AI review", doc.spec.independent_ai_review || "Not recorded");
    html += block("Human review", doc.spec.human_review || "Not recorded");
  }
  if (Array.isArray(release.notices) && release.notices.length > 0) {
    html += list(release.notices.map((notice) => notice.severity.toUpperCase() + ": " + notice.reason));
  }
  const reviews = doc.reviews || [];
  if (reviews.length === 0) html += '<p class="small muted">No optional review reports recorded for this release.</p>';
  else html += list(reviews.map((review) => review.kind + " by " + review.reviewer + " (" + review.date + "): " + review.result + (review.independent ? ", independent" : "") + ". " + review.report));
  return html;
}

function cellMaintenance(column) {
  const release = column.release;
  if (!release) return '<p class="small muted">Unavailable</p>';
  const doc = release.document;
  return block("Maintenance", doc.assessment.maintenance || "Unspecified") + block("Maturity", doc.classification.maturity || "Unspecified") + block("Last updated", doc.spec.updated) + block("License", doc.spec.license) + block("Portability", doc.assessment.portability || "Unspecified");
}

function cellAlternatives(column) {
  const release = column.release;
  if (!release) return '<p class="small muted">Unavailable</p>';
  const doc = release.document;
  const relations = doc.relations || [];
  let html = block("Supersession", certainty(doc.assessment.supersession));
  if (relations.length === 0) html += '<p class="small muted">No related methods listed in this release.</p>';
  else {
    html += '<ul class="small">';
    for (const relation of relations) {
      const target = relation.entry ? \`<a href="/specs/\${esc(relation.entry)}\${relation.version ? "/" + esc(relation.version) : ""}/">\${esc(relation.target)}</a>\` : esc(relation.target);
      html += \`<li><strong>\${esc(relation.kind)}:</strong> \${target}\${relation.version ? " (pinned " + esc(relation.version) + ")" : ""}. \${esc(relation.reason)}\${relation.conditions ? " Conditions: " + esc(relation.conditions) : ""}</li>\`;
    }
    html += "</ul>";
  }
  return html;
}

function taskGroups(columns) {
  const taskIds = new Set();
  for (const column of columns) {
    if (!column.release) continue;
    for (const task of column.release.resolvedTasks || []) taskIds.add(task);
  }
  return [...taskIds].sort();
}

function capabilityCell(column, taskId) {
  if (!column.release) return '<p class="small muted">Unavailable</p>';
  const solved = (column.release.resolvedTasks || []).includes(taskId);
  const keys = Object.keys(CAPABILITIES).filter((key) => (CAPABILITIES[key].tasks || []).includes(taskId)).sort();
  if (keys.length === 0) return '<p class="small muted">No registered capability for this task.</p>';
  let html = "";
  for (const key of keys) {
    const state = solved ? ((column.capabilityStates || {})[taskId] || {})[key] || "unknown" : "inapplicable";
    html += \`<p class="small"><a href="/capabilities/latest/#capability-\${esc(key)}"><code>\${esc(key)}</code></a>: <strong>\${esc(stateLabel(state))}</strong></p>\`;
  }
  return html;
}

function renderComparison(columns, canonicalPath) {
  const criteria = [
    ["Suitability", cellSuitability],
    ["Disqualifying conditions", cellDisqualifying],
    ["Guarantees", cellGuarantees],
    ["Implementation difficulty and rationale", cellImplementation],
    ["Worst and amortized costs", cellCosts],
    ["Practical bottlenecks and hardware assumptions", cellBottlenecks],
    ["Evidence and notices", cellEvidence],
    ["Maintenance, maturity and license", cellMaintenance],
    ["Alternatives", cellAlternatives],
  ];
  const tasks = taskGroups(columns);
  let rows = "";
  for (const [label, render] of criteria) {
    rows += \`<tr><th scope="row">\${esc(label)}</th>\`;
    for (const column of columns) rows += \`<td data-release="\${esc(column.title)}">\${render(column)}</td>\`;
    rows += "</tr>";
    if (label === "Guarantees") {
      for (const taskId of tasks) {
        const taskLabel = TASK_LABELS[taskId] || taskId;
        const taskPage = TASK_PAGES[taskId] || ("/tasks/" + taskId + "/");
        rows += \`<tr><th scope="row">Capabilities — <a href="\${esc(taskPage)}">\${esc(taskLabel)}</a></th>\`;
        for (const column of columns) rows += \`<td data-release="\${esc(column.title)}">\${capabilityCell(column, taskId)}</td>\`;
        rows += "</tr>";
      }
    }
  }
  let head = '<tr><th scope="col">Criterion</th>';
  for (const column of columns) head += renderColumnHead(column);
  head += "</tr>";
  const allAvailable = columns.every((column) => column.release);
  const names = columns.map(column => column.title).join(" vs ");
  const hasVersions = columns.every(column => column.release || column.previewVersion);
  const exactQuery = "/compare/?" + columns.map((column, index) =>
    "abcd"[index] + "=" + encodeURIComponent(column.id + "@" + (column.release?.version ?? column.previewVersion))
  ).join("&");
  const shareActions = hasVersions
    ? \`<a class="button-primary" href="\${esc(exactQuery)}">\${allAvailable ? "Compare these exact releases" : "Compare versions including drafts"}</a>\`
    : "";
  const body = \`<section aria-labelledby="comparison-heading">
<h1 id="comparison-heading" class="page-heading">\${esc(names)}</h1>
<p class="page-intro">This page follows current recommendations as they change. An exact comparison keeps the versions you choose.</p>
\${allAvailable ? "" : '<p class="notice">Some methods have no current recommendation. Drafts are available separately when selected for preview.</p>'}
<div class="release-action-row">\${shareActions}<a class="button-secondary" href="/compare/">Choose other methods</a></div>
<div class="compare-table-wrap" tabindex="0" role="region" aria-label="Current comparison table"><table class="compare-table" data-columns="\${columns.length}"><caption class="sr-only">Comparison of \${esc(columns.map((c) => c.id).join(", "))}</caption><thead>\${head}</thead><tbody>\${rows}</tbody></table></div>
<p class="small muted">Compare performance only for equivalent workloads. Snapshot <code>\${esc(SNAPSHOT.slice(0, 12))}</code>.</p>
</section>\`;
  return page(
    names + " | AlgSpec",
    "Compare " + names + " by use case, guarantees, performance costs and evidence.",
    canonicalPath,
    body,
    !allAvailable,
  );
}

async function readRecord(env, url, id) {
  const target = new URL("/data/v1/compare/" + encodeURIComponent(id) + ".json", url.origin);
  let response;
  try {
    response = await env.ASSETS.fetch(new Request(target.toString(), { headers: { Accept: "application/json" }, method: "GET" }));
  } catch (error) {
    return { error: "asset-fetch-failed" };
  }
  if (!response.ok) return { error: "missing-record", status: response.status };
  let json;
  try { json = await response.json(); } catch (error) { return { error: "malformed-record" }; }
  if (!json || json.snapshot !== SNAPSHOT || json.id !== id || !json.column || json.column.id !== id) {
    return { error: "snapshot-mismatch" };
  }
  return { column: json.column };
}

function parseCompare(pathname) {
  if (!pathname.startsWith("/compare/") || pathname === "/compare/") return null;
  const rest = pathname.slice("/compare/".length);
  if (rest.endsWith("//")) return { invalid: true };
  const trimmed = rest.endsWith("/") ? rest.slice(0, -1) : rest;
  if (trimmed.length === 0) return { invalid: true };
  const segments = trimmed.split("/");
  if (segments.length < 2 || segments.length > 4) return { invalid: true };
  if (segments.some((segment) => !ID_PATTERN.test(segment))) return { invalid: true };
  if (new Set(segments).size !== segments.length) return { invalid: true };
  if (!segments.every((id) => METHOD_IDS.has(id))) return { invalid: true };
  const sorted = [...segments].sort();
  const canonical = "/compare/" + sorted.join("/") + "/";
  return { ids: sorted, canonical, redirect: pathname !== canonical };
}

function invalidComparison() {
  const body = \`<section><h1 class="page-heading">Comparison not found</h1><p class="page-intro">A current comparison needs two to four distinct, known method IDs in one trailing-slash path. Unknown IDs, duplicates and invalid counts are not substituted.</p><ul class="task-list"><li><a href="/specs/">Browse and search specifications</a></li><li><a href="/tasks/">Browse by problem</a></li><li><a href="/compare/">Open the comparison chooser</a></li></ul></section>\`;
  return new Response(page("Comparison not found — AlgSpec", "Invalid AlgSpec comparison selection.", "/compare/", body, true), {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function unavailableComparison(detail) {
  const body = \`<section><h1 class="page-heading">Comparison temporarily unavailable</h1><p class="page-intro">The catalog snapshot did not provide a consistent comparison record (\${esc(detail)}). No mixed-snapshot comparison was rendered. Retry shortly; the browser will revalidate on the next request.</p><ul class="task-list"><li><a href="/compare/">Open the comparison chooser</a></li><li><a href="/specs/">Browse specifications</a></li></ul></section>\`;
  return new Response(page("Comparison temporarily unavailable — AlgSpec", "Retry the AlgSpec comparison.", "/compare/", body, true), {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "1" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method || "GET";
    if (REDIRECTS.has(path)) {
      return new Response(null, { status: 302, headers: { Location: REDIRECTS.get(path), "Cache-Control": "no-store" } });
    }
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
      return new Response(method === "HEAD" ? null : assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }
    if (path.startsWith("/specs/") && path.endsWith(".toml")) return plain(404, "No such specification download.");
    if (path.startsWith("/compare/") && path !== "/compare/") {
      if (method !== "GET" && method !== "HEAD") return plain(405, "Method not allowed.", { Allow: "GET, HEAD" });
      const parsed = parseCompare(path);
      if (!parsed) return env.ASSETS.fetch(request);
      if (parsed.invalid) {
        const response = invalidComparison();
        return method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
      }
      if (parsed.redirect) {
        return new Response(null, { status: 302, headers: { Location: parsed.canonical, "Cache-Control": "no-store" } });
      }
      const loaded = await Promise.all(parsed.ids.map((id) => readRecord(env, url, id)));
      const failure = loaded.find((item) => item.error);
      if (failure) {
        const response = unavailableComparison(failure.error);
        return method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
      }
      const html = renderComparison(loaded.map((item) => item.column), parsed.canonical);
      return new Response(method === "HEAD" ? null : html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "Content-Language": "en" },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
`;
}
