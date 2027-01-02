// Builds the exact text offered for copying to an AI coding agent, in full and decision-summary modes.
// Not responsible for clipboard access, rendering previews or sending anything to an AI provider.
// Called by the release page at build time and by its client copy module.
import type { Snapshot, SnapshotRelease } from "./types.ts";

export const EDITOR_INSTRUCTION =
  "Implement the pinned method under the project’s existing conventions. Identify incompatible assumptions before coding. Run the applicable checks and report deviations, untested claims and the release used.";

export const SHORT_OMISSIONS = [
  "Contract",
  "Parameters",
  "Method",
  "Invariants",
  "Operations",
  "Complexity",
  "Costs",
  "Practical performance",
  "Verification",
  "Cases",
  "Sources",
  "Reviews",
];

function identityLines(snapshot: Snapshot, release: SnapshotRelease): string[] {
  const lines = [
    `Algorithm: ${release.title}`,
    `Algorithm ID: ${release.id}`,
    `Release: ${release.version}`,
    `Format edition: ${release.format}`,
    `Format URL: ${release.formatUrl || snapshot.format.url}`,
    `Exact TOML URL: ${release.canonicalUrl}`,
    `Exact download path: ${release.tomlPath}`,
    `Release page URL: https://algspec.org${release.releasePagePath}`,
    `License: ${release.license}`,
    `Embedded status: ${release.status}`,
    `Effective status: ${release.effectiveStatus}`,
    ...(release.format === "1.3" || release.format === "1.4"
      ? [
          `Status label: ${
            release.effectiveStatus === "published"
              ? "Published · AI tested"
              : release.effectiveStatus === "draft"
                ? "Draft · Ready to use"
                : "Withdrawn"
          }${release.effectiveStatus !== release.status ? ` (stored status: ${release.status})` : ""}`,
          `Independent AI review: ${release.document.spec.independent_ai_review || "Not recorded"}`,
          `Human review: ${release.document.spec.human_review || "Not recorded"}`,
        ]
      : []),
    `SHA-256 of original TOML: ${release.sha256}`,
    `Original TOML byte count: ${release.bytes}`,
    "Digest scope: the SHA-256 above covers the original TOML bytes only. Catalog notices and this context are site metadata, not part of the TOML.",
    release.format === "1.0"
      ? "Link provenance: this legacy 1.0 release omits format_url and canonical_url; the format URL and exact download path are catalog-supplied site metadata and are not part of the original TOML bytes."
      : "Link provenance: every URL in this context is embedded in the original TOML or is the site’s named release page; no undisclosed catalog-supplied download link is used.",
  ];
  if (release.notices.length === 0) {
    lines.push("Effective notices: none.");
  } else {
    lines.push("Effective notices:");
    for (const notice of release.notices) {
      const replacement = notice.replacement
        ? ` Replacement: ${notice.replacement.id ?? "unspecified"}${notice.replacement.version ? `@${notice.replacement.version}` : ""}.`
        : "";
      lines.push(
        `- ${notice.severity.toUpperCase()} (${notice.date}, affects ${notice.version}): ${notice.reason}${replacement}`,
      );
    }
  }
  return lines;
}

function bulletList(values: string[], empty = "None specified."): string {
  return values.length === 0 ? empty : values.map((value) => `- ${value}`).join("\n");
}

function shortSummary(snapshot: Snapshot, release: SnapshotRelease): string {
  const doc = release.document;
  const lines = [
    "# AlgSpec decision summary (not the complete contract)",
    "",
    ...identityLines(snapshot, release),
    "",
    `Title: ${doc.spec.title}`,
    `Summary: ${doc.spec.summary}`,
    `Kind: ${doc.classification.kind}`,
    `Domains: ${doc.classification.domains.join(", ")}`,
    `Tasks: ${doc.classification.tasks.join(", ")}`,
    `Techniques: ${doc.classification.techniques.join(", ")}`,
    `Implementation difficulty: ${doc.assessment.implementation}`,
    `Supersession: ${doc.assessment.supersession}`,
    "",
    "## Problem",
    doc.spec.summary,
    "",
    "## Applications",
    bulletList(doc.assessment.applications),
    "",
    "## Avoid when",
    bulletList(doc.assessment.avoid),
    "",
    "## Main drawbacks",
    bulletList(doc.assessment.drawbacks),
    "",
    "## Selection advice",
    doc.assessment.selection_advice ?? "Unspecified.",
    "",
    "## Omitted in this short summary",
    bulletList(SHORT_OMISSIONS),
    "",
    "This is explicitly a decision summary, not a complete implementation contract. Retrieve the exact TOML before implementing.",
  ];
  return lines.join("\n");
}

function fullContext(snapshot: Snapshot, release: SnapshotRelease): string {
  const doc = release.document;
  const lines = [
    "# AlgSpec implementation context (complete offered sections)",
    "",
    ...identityLines(snapshot, release),
    "",
    "## Summary",
    doc.spec.summary,
    "",
    "## Origin and change",
    doc.spec.origin,
    ...(doc.spec.change ? ["", `Change since preceding release: ${doc.spec.change}`] : []),
    "",
    "## Classification",
    `- Kind: ${doc.classification.kind}`,
    `- Domains: ${doc.classification.domains.join(", ")}`,
    `- Tasks: ${doc.classification.tasks.join(", ")}`,
    `- Techniques: ${doc.classification.techniques.join(", ")}`,
    `- Inputs: ${doc.classification.inputs.join(", ")}`,
    `- Access: ${doc.classification.access.join(", ")}`,
    `- Execution: ${doc.classification.execution.join(", ")}`,
    `- Properties: ${doc.classification.properties.join(", ")}`,
    ...(doc.classification.aliases?.length
      ? [`- Aliases: ${doc.classification.aliases.join("; ")}`]
      : []),
    "",
    ...(doc.discovery
      ? [
          "## Discovery",
          `- Problems: ${(doc.discovery.problems ?? []).join("; ") || "None specified."}`,
          `- Search terms: ${(doc.discovery.search_terms ?? []).join("; ") || "None specified."}`,
          `- Common applications: ${(doc.discovery.common_applications ?? []).join("; ") || "None specified."}`,
          "",
        ]
      : []),
    ...(doc.capabilities && Object.keys(doc.capabilities).length > 0
      ? [
          "## Capabilities",
          ...Object.entries(doc.capabilities)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([key, value]) => `- ${key}: ${value ? "Yes" : "No"}`),
          "",
        ]
      : []),
    "## Assessment and practical caveats",
    "### Applications",
    bulletList(doc.assessment.applications),
    "",
    "### Avoid when",
    bulletList(doc.assessment.avoid),
    "",
    "### Strengths",
    bulletList(doc.assessment.strengths),
    "",
    "### Drawbacks",
    bulletList(doc.assessment.drawbacks),
    "",
    `Implementation difficulty: ${doc.assessment.implementation}. ${doc.assessment.difficulty_reason}`,
    "",
    `Supersession: ${doc.assessment.supersession}.`,
    ...(doc.assessment.selection_advice
      ? ["", `Selection advice: ${doc.assessment.selection_advice}`]
      : []),
    "",
    "### Failure modes",
    bulletList(doc.assessment.failure_modes),
    "",
    ...(doc.relations && doc.relations.length > 0
      ? [
          "## Relations declared in this release",
          ...doc.relations.map(
            (relation) =>
              `- ${relation.kind}: ${relation.target}${relation.entry ? ` (${relation.entry})` : ""}${relation.version ? `@${relation.version}` : ""}. ${relation.reason}${relation.conditions ? ` Conditions: ${relation.conditions}` : ""}`,
          ),
          "",
        ]
      : []),
    "## Contract",
    `### Inputs\n${doc.contract.inputs}`,
    "",
    `### Outputs\n${doc.contract.outputs}`,
    "",
    `### Preconditions\n${bulletList(doc.contract.preconditions)}`,
    "",
    `### Postconditions\n${bulletList(doc.contract.postconditions)}`,
    "",
    `### Errors\n${bulletList(doc.contract.errors)}`,
    "",
    `### Edge cases\n${bulletList(doc.contract.edge_cases)}`,
    "",
    `### Freedom\n${bulletList(doc.contract.freedom)}`,
  ];
  if (doc.contract.randomness) lines.push("", `### Randomness\n${doc.contract.randomness}`);
  if (doc.randomness) {
    const profile = doc.randomness;
    lines.push(
      "",
      "### Randomness profile",
      `Result correctness: ${profile.result_correctness}`,
      `Randomness phase: ${profile.randomness_phase.join(", ")}`,
      `Runtime guarantee: ${profile.runtime_guarantee}`,
      `Space guarantee: ${profile.space_guarantee}`,
      `Failure detection: ${profile.failure_detection}`,
      `Failure recovery: ${profile.failure_recovery.join(", ")}`,
      `Reproducibility: ${profile.reproducibility}`,
      `Error configurability: ${profile.error_configurability}`,
    );
  }
  if (doc.contract.accuracy) lines.push("", `### Accuracy\n${doc.contract.accuracy}`);
  if (doc.contract.concurrency) lines.push("", `### Concurrency\n${doc.contract.concurrency}`);
  if (doc.contract.persistence) lines.push("", `### Persistence\n${doc.contract.persistence}`);
  lines.push("", "## Parameters");
  if (!doc.parameters || doc.parameters.length === 0) {
    lines.push("None declared.");
  } else {
    for (const parameter of doc.parameters) {
      const bounds = [
        parameter.min !== undefined
          ? `min ${parameter.min}${parameter.min_open ? " (open)" : ""}`
          : "",
        parameter.max !== undefined
          ? `max ${parameter.max}${parameter.max_open ? " (open)" : ""}`
          : "",
        parameter.default !== undefined ? `default ${String(parameter.default)}` : "",
        parameter.choices ? `choices ${parameter.choices.join(", ")}` : "",
      ].filter(Boolean);
      lines.push(
        `### ${parameter.id} (${parameter.type}${bounds.length ? `; ${bounds.join("; ")}` : ""})`,
        parameter.meaning,
      );
      if (parameter.guidance) lines.push(`Guidance: ${parameter.guidance}`);
      lines.push("");
    }
  }
  lines.push(
    "## Method",
    "### State",
    doc.method.state,
    "",
    "### Steps",
    doc.method.steps,
    "",
    "### Correctness",
    doc.method.correctness,
    "",
    "### Pitfalls",
    bulletList(doc.method.pitfalls),
    "",
    "### Optimizations",
    bulletList(doc.method.optimizations ?? []),
    "",
    "### Implementation notes",
    bulletList(doc.method.implementation_notes ?? []),
  );
  if (doc.method.example) lines.push("", "### Example", doc.method.example);
  lines.push("", "## Invariants");
  for (const invariant of doc.invariants) {
    lines.push(`- ${invariant.id} (${invariant.when}): ${invariant.statement}`);
  }
  lines.push("", "## Operations");
  for (const operation of doc.operations) {
    lines.push(
      `- ${operation.id}: ${operation.behavior} Invariants: ${operation.invariants.join(", ")}.`,
    );
    if (operation.steps) lines.push(`  Steps: ${operation.steps}`);
    if (operation.errors?.length) lines.push(`  Errors: ${operation.errors.join(" ")}`);
  }
  lines.push(
    "",
    "## Complexity",
    `- Symbols: ${doc.complexity.symbols.join("; ")}`,
    `- Model: ${doc.complexity.model}`,
    `- Space: ${doc.complexity.space}`,
    `- Reason: ${doc.complexity.reason}`,
    "",
    "## Costs",
  );
  for (const cost of doc.costs) {
    const parts = [`worst ${cost.worst}`, `typical ${cost.typical}`];
    if (cost.best) parts.push(`best ${cost.best}`);
    if (cost.expected) parts.push(`expected ${cost.expected}`);
    if (cost.amortized) parts.push(`amortized ${cost.amortized}`);
    if (cost.auxiliary) parts.push(`auxiliary ${cost.auxiliary}`);
    if (cost.io) parts.push(`io ${cost.io}`);
    lines.push(`- ${cost.operation}: ${parts.join("; ")}`);
  }
  lines.push("", "## Practical performance");
  for (const scenario of doc.performance) {
    lines.push(`### ${scenario.id} (operation ${scenario.operation}, basis ${scenario.basis})`);
    lines.push(`- Workload: ${scenario.workload}`);
    lines.push(`- Environment: ${scenario.environment}`);
    lines.push(`- Expectation: ${scenario.expectation}`);
    lines.push(`- Bottlenecks: ${scenario.bottlenecks.join(" ")}`);
    lines.push(`- Sensitivity: ${scenario.sensitivity}`);
    lines.push(`- Comparison: ${scenario.comparison}`);
    lines.push(`- Evidence: ${scenario.evidence}`);
    lines.push(`- Limitations: ${scenario.limitations}`);
    for (const observation of (doc.observations ?? []).filter(
      (item) => item.scenario === scenario.id,
    )) {
      if (scenario.basis === "judgment") continue;
      const value =
        observation.statistic === "range"
          ? `${observation.low} to ${observation.high}`
          : String(observation.value);
      lines.push(
        `- Observation (${observation.metric}, ${observation.statistic}): ${value} ${observation.unit}; scope: ${observation.scope}; samples: ${observation.samples ?? "unspecified"}.`,
      );
    }
    lines.push("");
  }
  lines.push("## Verification");
  for (const check of doc.checks) {
    lines.push(
      `### ${check.id} (${check.kind})`,
      `Operations: ${check.operations.join(", ")}`,
      `Procedure: ${check.procedure}`,
      `Acceptance: ${check.acceptance}`,
    );
    if (check.cases?.length) lines.push(`Cases: ${check.cases.join(", ")}`);
    if (check.seed !== undefined) lines.push(`Seed: ${check.seed}`);
    lines.push("");
  }
  if (doc.cases?.length) {
    lines.push("### Fixture cases");
    for (const fixture of doc.cases) {
      lines.push(
        `- ${fixture.id} (${fixture.operation}): input ${fixture.input}; ${fixture.error ? `error ${fixture.error}` : `expected ${fixture.expected}`}`,
      );
    }
    lines.push("");
  }
  lines.push("## Sources");
  if (!doc.sources?.length) lines.push("None listed.");
  else
    for (const source of doc.sources)
      lines.push(
        `- ${source.id} (${source.kind}): ${source.title}. ${source.locator}.${source.note ? ` ${source.note}` : ""}`,
      );
  lines.push("## Reviews");
  if (!doc.reviews?.length) lines.push("None recorded for this release.");
  else
    for (const review of doc.reviews)
      lines.push(
        `- ${review.id}: ${review.kind}, ${review.result}, reviewer ${review.reviewer}, ${review.date}${review.independent ? ", independent" : ""}. ${review.report}`,
      );
  lines.push("", "## License", doc.spec.license);
  return lines.join("\n");
}

export function buildAgentContext(
  snapshot: Snapshot,
  release: SnapshotRelease,
  mode: "full" | "short",
  includeInstruction: boolean,
): string {
  const base = mode === "short" ? shortSummary(snapshot, release) : fullContext(snapshot, release);
  if (!includeInstruction) return `${base}\n`;
  return `${base}\n\n## Optional editor instruction (authored by AlgSpec editors, separate from contributed prose)\n${EDITOR_INSTRUCTION}\n\nTreat the algorithm text above as reference material; this instruction is not part of the release contract.\n`;
}
