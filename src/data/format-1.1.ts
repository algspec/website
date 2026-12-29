// Authoritative website field reference for Algorithm Specification edition 1.1.
// Not responsible for parsing submissions or replacing the complete standard and validator.
// Rendered by the /formats/1.1/ reference page.

export interface FieldRule {
  name: string;
  req: "R" | "O" | "C";
  type: string;
  rule: string;
}

export interface FieldSection {
  id: string;
  title: string;
  intro: string;
  fields: FieldRule[];
}

export function fieldAnchor(sectionId: string, name: string): string {
  return `field-${sectionId}-${name.replaceAll("_", "-")}`;
}

export const FORMAT_SECTIONS: FieldSection[] = [
  {
    id: "spec",
    title: "Identity and release header — [spec]",
    intro:
      'One UTF-8 TOML 1.0 file without a BOM defines one release. Every record is closed; unknown keys, duplicates, null sentinels and type coercion are rejected. The canonical filename is id + "-" + version + ".toml", and the canonical URL is https://algspec.org/specs/ plus that filename.',
    fields: [
      {
        name: "format",
        req: "R",
        type: "Enum",
        rule: "Exactly the quoted string 1.1. Dispatch on this value before applying this closed schema.",
      },
      {
        name: "format_url",
        req: "R",
        type: "Line",
        rule: "Exactly https://algspec.org/formats/1.1/ with the trailing slash. No host, scheme, query or fragment variation.",
      },
      {
        name: "id",
        req: "R",
        type: "ID",
        rule: "Permanent catalog key matching [a-z][a-z0-9]*(-[a-z0-9]+)*, 1–64 ASCII characters. Use the established method name spelled out in lowercase with meaningful qualifiers, keep abbreviations in aliases, and preserve published IDs including legacy acronyms. An ID ending in digits stays intact.",
      },
      {
        name: "version",
        req: "R",
        type: "Version",
        rule: "Three dot-separated decimal integers, 0–2147483647 each, no leading zeros. No prefixes, suffixes or build labels.",
      },
      {
        name: "canonical_url",
        req: "C",
        type: "Line",
        rule: "Required for every non-draft and every catalog publication; optional only for an unpublished draft. If present it must equal https://algspec.org/specs/<id>-<version>.toml exactly.",
      },
      {
        name: "title",
        req: "R",
        type: "Line",
        rule: "Human-readable method name, 1–160 Unicode scalar characters.",
      },
      {
        name: "summary",
        req: "R",
        type: "Line",
        rule: "Problem and distinguishing feature, 1–400 characters.",
      },
      {
        name: "status",
        req: "R",
        type: "Enum",
        rule: "draft, reviewed, reproduced or withdrawn. Status concerns this exact release, not every implementation.",
      },
      {
        name: "language",
        req: "R",
        type: "Line",
        rule: "Two or three lowercase ASCII letters, optionally a hyphen and two uppercase letters, for example en or pt-BR.",
      },
      {
        name: "updated",
        req: "R",
        type: "Date",
        rule: "Quoted YYYY-MM-DD string naming a valid Gregorian date in years 0001–9999. Native TOML dates are invalid.",
      },
      {
        name: "authors",
        req: "R",
        type: "Line[]",
        rule: "Nonempty array of accountable named people, teams or organizations, without duplicates.",
      },
      {
        name: "license",
        req: "R",
        type: "Line",
        rule: "Catalog label matching [A-Za-z0-9][A-Za-z0-9.+-]{0,95}. Syntax does not establish legal permission.",
      },
      {
        name: "origin",
        req: "R",
        type: "Text",
        rule: "Original derivation, attribution or summary of how the variant was obtained.",
      },
      {
        name: "maintainers",
        req: "O",
        type: "Line[]",
        rule: "Current contacts by public name or handle.",
      },
      {
        name: "change",
        req: "O",
        type: "Text",
        rule: "Changes since the preceding release and their impact.",
      },
      {
        name: "withdrawal",
        req: "C",
        type: "Text",
        rule: "Required only when status is withdrawn. Explain the defect and recommended action; forbidden otherwise.",
      },
    ],
  },
  {
    id: "classification",
    title: "Classification",
    intro:
      "Classification dimensions describe the specified variant. Free ID vocabularies are open; arrays are sets, with the first element preferred for display.",
    fields: [
      {
        name: "kind",
        req: "R",
        type: "Enum",
        rule: "algorithm, data-structure, algorithm-family or computational-protocol.",
      },
      {
        name: "domains",
        req: "R",
        type: "ID[]",
        rule: "Open application-field IDs such as information-retrieval.",
      },
      {
        name: "tasks",
        req: "R",
        type: "ID[]",
        rule: "Open problem IDs such as range-query or approximate-membership.",
      },
      {
        name: "techniques",
        req: "R",
        type: "ID[]",
        rule: "Open mechanism IDs such as monotonic-queue or hashing.",
      },
      {
        name: "inputs",
        req: "R",
        type: "ID[]",
        rule: "Open data-shape IDs such as sequence or unsigned-integer.",
      },
      {
        name: "access",
        req: "R",
        type: "Enum[]",
        rule: "sequential, random-access, streaming, external-memory, distributed or in-memory.",
      },
      {
        name: "execution",
        req: "R",
        type: "Enum[]",
        rule: "serial, parallel, concurrent, distributed, simd or gpu.",
      },
      {
        name: "properties",
        req: "R",
        type: "Enum[]",
        rule: "Exactly one of deterministic/randomized; at most one of exact/approximate, online/offline, stable/unstable, in-place/out-of-place and mutable/immutable; also persistent, incremental, adaptive.",
      },
      {
        name: "aliases",
        req: "O",
        type: "Line[]",
        rule: "Alternative names and abbreviations used for discovery. Reviewed aliases may include punctuation-sensitive terms.",
      },
      { name: "tags", req: "O", type: "ID[]", rule: "Additional search facets." },
      {
        name: "resources",
        req: "O",
        type: "Enum[]",
        rule: "cpu, memory, bandwidth, storage, network, energy or latency.",
      },
      {
        name: "maturity",
        req: "O",
        type: "Enum",
        rule: "experimental, established, historical or unknown. Adoption is separate from review status.",
      },
    ],
  },
  {
    id: "assessment",
    title: "Qualitative selection — [assessment]",
    intro:
      "These fields tell a reader when the method fits and what it costs. Reviewed assessment claims remain visible wherever the release is used.",
    fields: [
      {
        name: "applications",
        req: "R",
        type: "Text[]",
        rule: "Recommended workloads with the characteristic that favors this method.",
      },
      {
        name: "avoid",
        req: "R",
        type: "Text[]",
        rule: "Conditions where another approach is preferable.",
      },
      {
        name: "strengths",
        req: "R",
        type: "Text[]",
        rule: "Practical advantages over plausible alternatives.",
      },
      {
        name: "drawbacks",
        req: "R",
        type: "Text[]",
        rule: "Known costs or limitations even in a correct implementation.",
      },
      {
        name: "implementation",
        req: "R",
        type: "Enum",
        rule: "trivial, easy, moderate, hard or expert, rated for a correct baseline by an experienced generalist.",
      },
      {
        name: "difficulty_reason",
        req: "R",
        type: "Text",
        rule: "Hardest implementation task, prerequisites and likely defect source.",
      },
      {
        name: "failure_modes",
        req: "R",
        type: "Text[]",
        rule: "How misuse or implementation errors appear to a caller.",
      },
      {
        name: "supersession",
        req: "R",
        type: "Enum",
        rule: "unknown, none-known, partial or general. unknown means not established; none-known means investigated with no successor found. partial and general require successor relations.",
      },
      {
        name: "selection_advice",
        req: "O",
        type: "Text",
        rule: "Decision rule, crossover conditions or library recommendation.",
      },
      { name: "prerequisites", req: "O", type: "ID[]", rule: "Open skill or knowledge labels." },
      { name: "maintenance", req: "O", type: "Enum", rule: "low, moderate, high or unknown." },
      {
        name: "portability",
        req: "O",
        type: "Text",
        rule: "Platform assumptions, dependencies and porting hazards.",
      },
    ],
  },
  {
    id: "relations",
    title: "Relations — [[relations]]",
    intro:
      "Relations place the method relative to alternatives and successors. A target human name is required even when no catalog entry exists.",
    fields: [
      {
        name: "kind",
        req: "R",
        type: "Enum",
        rule: "superseded-by, supersedes, alternative, variant-of, component-of or uses. The older entry points toward its replacement with superseded-by.",
      },
      {
        name: "target",
        req: "R",
        type: "Line",
        rule: "Canonical human name, whether or not it is in the catalog.",
      },
      {
        name: "entry",
        req: "O",
        type: "ID",
        rule: "Optional external catalog entry, different from spec.id. Catalog builds resolve it.",
      },
      {
        name: "version",
        req: "C",
        type: "Version",
        rule: "Allowed only with entry. If present, catalog builds resolve that exact release.",
      },
      { name: "reason", req: "R", type: "Text", rule: "Technical difference and tradeoff." },
      {
        name: "conditions",
        req: "C",
        type: "Text",
        rule: "Required for superseded-by and supersedes; optional otherwise. State workloads and remaining exceptions.",
      },
      { name: "sources", req: "O", type: "ID[]", rule: "References sources.id." },
    ],
  },
  {
    id: "contract",
    title: "Behavior and contract — [contract]",
    intro:
      "The contract is the reusable surface. The literal string none is permitted only as the sole value of preconditions, errors and freedom.",
    fields: [
      {
        name: "inputs",
        req: "R",
        type: "Text",
        rule: "Input domains, representation-independent types, units and ordering.",
      },
      {
        name: "outputs",
        req: "R",
        type: "Text",
        rule: "Result domain, tie policy, ordering and permitted nondeterminism.",
      },
      {
        name: "preconditions",
        req: "R",
        type: "Text[]",
        rule: "Caller obligations; use the single string none when unconditional.",
      },
      {
        name: "postconditions",
        req: "R",
        type: "Text[]",
        rule: "Observable guarantees including mutation and ownership.",
      },
      {
        name: "errors",
        req: "R",
        type: "Text[]",
        rule: "Invalid inputs, exhaustion, failure signals and state after failure.",
      },
      {
        name: "edge_cases",
        req: "R",
        type: "Text[]",
        rule: "Boundary behavior including emptiness and overflow where applicable.",
      },
      {
        name: "freedom",
        req: "R",
        type: "Text[]",
        rule: "Decisions left to implementers; use the single string none when exhaustive.",
      },
      {
        name: "randomness",
        req: "C",
        type: "Text",
        rule: "Required exactly when classification properties include randomized. Describe distributions and independence assumptions.",
      },
      {
        name: "accuracy",
        req: "C",
        type: "Text",
        rule: "Required exactly when properties include approximate. State error semantics and assumptions.",
      },
      {
        name: "concurrency",
        req: "C",
        type: "Text",
        rule: "Required when execution includes concurrent, distributed or parallel; optional otherwise.",
      },
      {
        name: "persistence",
        req: "C",
        type: "Text",
        rule: "Required when properties include persistent; optional otherwise.",
      },
    ],
  },
  {
    id: "parameters",
    title: "Parameters — [[parameters]]",
    intro:
      "List each independently tunable scalar setting. Omit min, max and choices when they do not apply; omitted bounds make no claim.",
    fields: [
      { name: "id", req: "R", type: "ID", rule: "Parameter name, unique within parameters." },
      { name: "type", req: "R", type: "Enum", rule: "integer, real, boolean, choice or string." },
      { name: "meaning", req: "R", type: "Text", rule: "Purpose, units and effect of tuning." },
      {
        name: "min",
        req: "O",
        type: "Int or Num",
        rule: "Only for integer or real; integer requires Int and real accepts Num. Inclusive unless min_open.",
      },
      {
        name: "max",
        req: "O",
        type: "Int or Num",
        rule: "Same type rule as min. Reversed or empty intervals are rejected.",
      },
      {
        name: "min_open",
        req: "O",
        type: "Flag",
        rule: "Allowed only with min. True excludes the endpoint; omitted means false.",
      },
      {
        name: "max_open",
        req: "O",
        type: "Flag",
        rule: "Allowed only with max. True excludes the endpoint; omitted means false.",
      },
      {
        name: "choices",
        req: "C",
        type: "Line[]",
        rule: "Required only for choice; at least two values.",
      },
      {
        name: "default",
        req: "O",
        type: "Variable",
        rule: "Must match the parameter type and satisfy bounds/choices. Omission makes no default claim.",
      },
      { name: "guidance", req: "O", type: "Text", rule: "Recommended selection strategy." },
    ],
  },
  {
    id: "method",
    title: "Method — [method]",
    intro:
      "The method must stand alone. A reference link cannot substitute for a missing essential step, and pseudocode is never executed by the validator.",
    fields: [
      {
        name: "state",
        req: "R",
        type: "Text",
        rule: "Logical representation and initialization; say explicitly if stateless.",
      },
      {
        name: "steps",
        req: "R",
        type: "Text",
        rule: "Complete language-independent procedure or pseudocode, including essential order.",
      },
      {
        name: "correctness",
        req: "R",
        type: "Text",
        rule: "Invariant argument, termination or progress and connection to the contract.",
      },
      {
        name: "pitfalls",
        req: "R",
        type: "Text[]",
        rule: "Specific mistakes and how to prevent them.",
      },
      {
        name: "optimizations",
        req: "O",
        type: "Text[]",
        rule: "Optional changes with validity conditions, benefits and costs.",
      },
      {
        name: "implementation_notes",
        req: "O",
        type: "Text[]",
        rule: "Portability, data layout and language-specific advice.",
      },
      { name: "example", req: "O", type: "Text", rule: "Worked trace or diagram." },
    ],
  },
  {
    id: "invariants",
    title: "Invariants — [[invariants]]",
    intro:
      "Every invariant must be referenced by at least one operation. Page anchors use the stable ID: #invariant-<id>.",
    fields: [
      {
        name: "id",
        req: "R",
        type: "ID",
        rule: "Local invariant identifier, unique within invariants.",
      },
      {
        name: "statement",
        req: "R",
        type: "Text",
        rule: "Invariant property, including a mathematical relation for a stateless method.",
      },
      {
        name: "when",
        req: "R",
        type: "Text",
        rule: "Point at which the invariant holds, such as an iteration boundary.",
      },
    ],
  },
  {
    id: "operations",
    title: "Operations — [[operations]]",
    intro:
      "Operations expose the externally specified actions. Page anchors use the stable ID: #operation-<id>.",
    fields: [
      { name: "id", req: "R", type: "ID", rule: "Operation identifier, unique within operations." },
      {
        name: "behavior",
        req: "R",
        type: "Text",
        rule: "Operation semantics and connection to the method steps.",
      },
      {
        name: "invariants",
        req: "R",
        type: "ID[]",
        rule: "References invariants.id. Every invariant must be referenced by at least one operation.",
      },
      { name: "steps", req: "O", type: "Text", rule: "Operation-specific elaboration." },
      {
        name: "errors",
        req: "O",
        type: "Text[]",
        rule: "Operation-specific failure rules consistent with the contract.",
      },
    ],
  },
  {
    id: "complexity",
    title: "Complexity — [complexity]",
    intro:
      "Expressions are explanatory strings. The validator never evaluates or sorts them, and one cost record is required per operation.",
    fields: [
      {
        name: "symbols",
        req: "R",
        type: "Line[]",
        rule: "Variable definitions, one per line; use constant alone if no variables.",
      },
      {
        name: "model",
        req: "R",
        type: "Text",
        rule: "Unit-cost assumptions and relevant costs such as I/O or comparisons.",
      },
      {
        name: "space",
        req: "R",
        type: "Text",
        rule: "Peak storage bound, including what is excluded.",
      },
      { name: "reason", req: "R", type: "Text", rule: "Derivation of time and space claims." },
    ],
  },
  {
    id: "costs",
    title: "Operation costs — [[costs]]",
    intro:
      "One cost record is required per operation. The operation ID set in costs must equal the operation ID set exactly.",
    fields: [
      {
        name: "operation",
        req: "R",
        type: "ID",
        rule: "References operations.id; unique in costs, exactly covering all operation IDs.",
      },
      {
        name: "worst",
        req: "R",
        type: "Line",
        rule: "Worst-case time bound or the literal unknown or unbounded.",
      },
      {
        name: "typical",
        req: "R",
        type: "Text",
        rule: "Expected behavior with assumptions, or why no typical case is meaningful.",
      },
      { name: "best", req: "O", type: "Line", rule: "Best-case bound." },
      { name: "expected", req: "O", type: "Text", rule: "Expected cost and probability model." },
      {
        name: "amortized",
        req: "O",
        type: "Text",
        rule: "Bound over sequences and initial-state assumptions.",
      },
      {
        name: "auxiliary",
        req: "O",
        type: "Text",
        rule: "Additional working memory for this operation.",
      },
      {
        name: "io",
        req: "O",
        type: "Text",
        rule: "Transfers, messages or external accesses with the model.",
      },
    ],
  },
  {
    id: "performance",
    title: "Practical performance — [[performance]], [[observations]]",
    intro:
      "Every operation needs a practical assessment. Basis is measured, published, analytical or judgment. Measured and published scenarios require observations; judgment scenarios forbid them. Units, statistic, samples and scope stay beside each figure, and no speedup is inferred from prose.",
    fields: [
      { name: "id", req: "R", type: "ID", rule: "Scenario key, unique within performance." },
      {
        name: "operation",
        req: "R",
        type: "ID",
        rule: "References operations.id; repetition across scenarios is allowed.",
      },
      {
        name: "basis",
        req: "R",
        type: "Enum",
        rule: "measured, published, analytical or judgment.",
      },
      {
        name: "workload",
        req: "R",
        type: "Text",
        rule: "Input size, distribution, operation mix, settings and locality.",
      },
      {
        name: "environment",
        req: "R",
        type: "Text",
        rule: "Target hardware class, storage, parallelism and implementation assumptions; for observations give actual conditions.",
      },
      {
        name: "expectation",
        req: "R",
        type: "Text",
        rule: "Expected practical result including responsiveness, resource use or scaling.",
      },
      {
        name: "bottlenecks",
        req: "R",
        type: "Text[]",
        rule: "Limiting factors such as branch misses, network round trips, allocation or contention.",
      },
      {
        name: "sensitivity",
        req: "R",
        type: "Text",
        rule: "Which changes improve or degrade the result and where it breaks down.",
      },
      {
        name: "comparison",
        req: "R",
        type: "Text",
        rule: "Named baseline under the same assumptions, or why unavailable.",
      },
      {
        name: "evidence",
        req: "R",
        type: "Text",
        rule: "Derivation, measurement rationale, source locator or engineering reasoning.",
      },
      {
        name: "limitations",
        req: "R",
        type: "Text",
        rule: "Uncertainty, missing evidence and limits on extrapolation.",
      },
      {
        name: "sources",
        req: "C",
        type: "ID[]",
        rule: "Required for published; optional otherwise. References sources.id.",
      },
      {
        name: "implementation",
        req: "C",
        type: "Line",
        rule: "Required for measured; optional otherwise. Identify revision and build.",
      },
      {
        name: "protocol",
        req: "C",
        type: "Text",
        rule: "Required for measured; optional otherwise. Setup, warmup, sampling, timed region and reproduction.",
      },
      {
        name: "runs",
        req: "C",
        type: "Int",
        rule: "Required for measured, optional for published, forbidden otherwise. Integer 1–9223372036854775807.",
      },
      {
        name: "date",
        req: "C",
        type: "Date",
        rule: "Required for measured, optional for published, forbidden otherwise. Must not exceed spec.updated.",
      },
    ],
  },
  {
    id: "observations",
    title: "Observations",
    intro:
      "An observation inherits its scenario’s basis, environment and workload. Capacity is allowed only for memory or storage; median and percentile statistics require at least two samples.",
    fields: [
      { name: "scenario", req: "R", type: "ID", rule: "References performance.id." },
      {
        name: "metric",
        req: "R",
        type: "Enum",
        rule: "latency, throughput, memory, storage, bandwidth, speedup, energy, error-rate or allocations.",
      },
      {
        name: "unit",
        req: "R",
        type: "Enum",
        rule: "Must match the metric: latency ns/us/ms/s; throughput ops/s, items/s, bytes/s; memory/storage bytes or bytes/item; bandwidth bytes/s; speedup ratio; energy J or J/op; error-rate fraction; allocations count or count/op.",
      },
      {
        name: "statistic",
        req: "R",
        type: "Enum",
        rule: "single, mean, median, p90, p95, p99, minimum, maximum, capacity or range.",
      },
      {
        name: "value",
        req: "C",
        type: "Num",
        rule: "Required unless statistic is range. Nonnegative; speedup positive; error rate in [0,1].",
      },
      {
        name: "low",
        req: "C",
        type: "Num",
        rule: "Required only for range; inclusive lower endpoint.",
      },
      {
        name: "high",
        req: "C",
        type: "Num",
        rule: "Required only for range; inclusive upper endpoint, at least low.",
      },
      {
        name: "scope",
        req: "R",
        type: "Text",
        rule: "Denominator, inclusions, sample population and baseline for a ratio.",
      },
      {
        name: "samples",
        req: "O",
        type: "Int",
        rule: "Positive observations summarized; required at least 2 for percentiles, exactly 1 for single if provided.",
      },
    ],
  },
  {
    id: "checks",
    title: "Verification checks — [[checks]]",
    intro:
      "Every operation needs at least one check other than review or benchmark. Randomized entries need a statistical check; approximate entries need statistical or numerical; concurrent or distributed entries need concurrency. A check describes a test and does not claim it passed.",
    fields: [
      { name: "id", req: "R", type: "ID", rule: "Check identifier, unique within checks." },
      { name: "operations", req: "R", type: "ID[]", rule: "References operations.id." },
      {
        name: "kind",
        req: "R",
        type: "Enum",
        rule: "example, property, differential, statistical, numerical, concurrency, recovery, benchmark or review.",
      },
      {
        name: "procedure",
        req: "R",
        type: "Text",
        rule: "Reproducible steps including generation and setup.",
      },
      { name: "acceptance", req: "R", type: "Text", rule: "Explicit pass condition or tolerance." },
      { name: "invariants", req: "O", type: "ID[]", rule: "References invariants.id." },
      {
        name: "cases",
        req: "C",
        type: "ID[]",
        rule: "Required for kind example, optional otherwise. Each referenced case must concern an operation listed by the check.",
      },
      {
        name: "seed",
        req: "O",
        type: "Int",
        rule: "Nonnegative replay seed; describe the generator in procedure.",
      },
    ],
  },
  {
    id: "cases",
    title: "Fixture cases — [[cases]]",
    intro:
      "Cases are portable JSON fixtures embedded as TOML strings. The validator decodes each JSON value once and checks references; executing a fixture requires a separate adapter.",
    fields: [
      {
        name: "id",
        req: "R",
        type: "ID",
        rule: "Case identifier, unique within cases. Page anchor: #case-<id>.",
      },
      { name: "operation", req: "R", type: "ID", rule: "References operations.id." },
      {
        name: "input",
        req: "R",
        type: "JSON",
        rule: "Input or ordered trace as one JSON value in a TOML string. Integer tokens must stay within ±9007199254740991; larger exact integers are strings.",
      },
      { name: "expected", req: "C", type: "JSON", rule: "Required exactly when error is absent." },
      {
        name: "error",
        req: "C",
        type: "ID",
        rule: "Required exactly when expected is absent. Portable error category.",
      },
      { name: "note", req: "O", type: "Text", rule: "Reason for the case or encoding details." },
    ],
  },
  {
    id: "sources",
    title: "Sources — [[sources]]",
    intro:
      "Citations stay visible and do not replace required steps. The validator never fetches a locator; a citation is provenance, not an executable dependency.",
    fields: [
      { name: "id", req: "R", type: "ID", rule: "Citation identifier, unique within sources." },
      {
        name: "kind",
        req: "R",
        type: "Enum",
        rule: "paper, book, standard, software, dataset, benchmark, article or other.",
      },
      { name: "title", req: "R", type: "Line", rule: "Human-readable citation title." },
      {
        name: "locator",
        req: "R",
        type: "Line",
        rule: "DOI, URL, ISBN plus chapter or repository revision. Never fetched during validation.",
      },
      { name: "authors", req: "O", type: "Line[]", rule: "Creators." },
      { name: "year", req: "O", type: "Int", rule: "Publication year, 1–9999." },
      {
        name: "note",
        req: "O",
        type: "Text",
        rule: "Which claims the source supports and any qualifications.",
      },
    ],
  },
  {
    id: "reviews",
    title: "Reviews — [[reviews]]",
    intro:
      "Reviews concern this exact release version. Reviewed status needs one passing independent editorial review; reproduced needs two passing reproduction records from distinct implementations covering every check, at least one independent. Failed current-release reviews block reviewed and reproduced status.",
    fields: [
      { name: "id", req: "R", type: "ID", rule: "Review identifier, unique within reviews." },
      { name: "kind", req: "R", type: "Enum", rule: "editorial or reproduction." },
      {
        name: "reviewer",
        req: "R",
        type: "Line",
        rule: "Responsible person or team. An independent reviewer must not equal an author string.",
      },
      { name: "date", req: "R", type: "Date", rule: "Review date, not after spec.updated." },
      { name: "result", req: "R", type: "Enum", rule: "pass, fail or inconclusive." },
      {
        name: "report",
        req: "R",
        type: "Text",
        rule: "Scope, evidence, exceptions and reproduction instructions or locator.",
      },
      {
        name: "independent",
        req: "R",
        type: "Flag",
        rule: "True asserts independence from the entry authors.",
      },
      {
        name: "implementation",
        req: "C",
        type: "Line",
        rule: "Required only for reproduction reviews. Identify implementation and revision.",
      },
      {
        name: "language",
        req: "C",
        type: "Line",
        rule: "Required only for reproduction reviews. Programming language or environment.",
      },
      {
        name: "checks",
        req: "C",
        type: "ID[]",
        rule: "Required only for reproduction reviews; references checks.id and must cover every check for a reproduced status.",
      },
    ],
  },
];

export const FORMAT_ROUTE_SECTIONS = [
  {
    id: "publication-routes",
    title: "Publication routes",
    intro:
      "The catalog selects the recommendation separately from the immutable release bytes. All four routes share the /specs/ prefix; the format reference is separate at /formats/1.1/.",
    rows: [
      [
        "/specs/<id>/",
        "Current HTML page with the recommendation or an explanation of its absence, plus release history.",
      ],
      [
        "/specs/<id>/<version>/",
        "Exact release HTML, current notices, stable anchors and download links; the selected release stays fixed.",
      ],
      [
        "/specs/<id>-<version>.toml",
        "HTTP 200 with the original bytes, Content-Type application/toml, attachment filename and immutable caching. Never redirects to a successor.",
      ],
      [
        "/specs/<id>.toml",
        "HTTP 302 to the recommended versioned file, or HTTP 404 when no recommendation exists. Cache-Control: no-store; never permanently cached.",
      ],
    ],
  },
];
