// Shared TypeScript shapes for the validator snapshot, parsed AlgSpec documents and browser data.
// Not responsible for producing data or enforcing validation rules.
// Imported by build modules, Astro pages and client scripts.
export type Numeric = string | number;

export interface ReleaseKeyParts {
  id: string;
  version: string;
}

export interface NoticeReplacement {
  id?: string;
  version?: string;
}

export interface Notice {
  version: string;
  severity: "advisory" | "withdrawn";
  date: string;
  reason: string;
  replacement?: NoticeReplacement;
}

export interface SpecInfo {
  format: string;
  format_url: string;
  id: string;
  version: string;
  canonical_url?: string;
  title: string;
  summary: string;
  status: "draft" | "reviewed" | "reproduced" | "withdrawn";
  language: string;
  updated: string;
  authors: string[];
  license: string;
  origin: string;
  maintainers?: string[];
  change?: string;
  withdrawal?: string;
}

export interface Classification {
  kind: string;
  domains: string[];
  tasks: string[];
  techniques: string[];
  inputs: string[];
  access: string[];
  execution: string[];
  properties: string[];
  aliases?: string[];
  tags?: string[];
  resources?: string[];
  maturity?: string;
}

export interface Relation {
  kind: string;
  target: string;
  entry?: string;
  version?: string;
  reason: string;
  conditions?: string;
  sources?: string[];
}

export interface Assessment {
  applications: string[];
  avoid: string[];
  strengths: string[];
  drawbacks: string[];
  implementation: string;
  difficulty_reason: string;
  failure_modes: string[];
  supersession: string;
  selection_advice?: string;
  prerequisites?: string[];
  maintenance?: string;
  portability?: string;
}

export interface Contract {
  inputs: string;
  outputs: string;
  preconditions: string[];
  postconditions: string[];
  errors: string[];
  edge_cases: string[];
  freedom: string[];
  randomness?: string;
  accuracy?: string;
  concurrency?: string;
  persistence?: string;
}

export interface Parameter {
  id: string;
  type: string;
  meaning: string;
  min?: Numeric;
  max?: Numeric;
  min_open?: boolean;
  max_open?: boolean;
  choices?: string[];
  default?: string | number | boolean;
  guidance?: string;
}

export interface Method {
  state: string;
  steps: string;
  correctness: string;
  pitfalls: string[];
  optimizations?: string[];
  implementation_notes?: string[];
  example?: string;
}

export interface Invariant {
  id: string;
  statement: string;
  when: string;
}

export interface Operation {
  id: string;
  behavior: string;
  invariants: string[];
  steps?: string;
  errors?: string[];
}

export interface Complexity {
  symbols: string[];
  model: string;
  space: string;
  reason: string;
}

export interface Cost {
  operation: string;
  worst: string;
  typical: string;
  best?: string;
  expected?: string;
  amortized?: string;
  auxiliary?: string;
  io?: string;
}

export interface PerformanceScenario {
  id: string;
  operation: string;
  basis: "measured" | "published" | "analytical" | "judgment";
  workload: string;
  environment: string;
  expectation: string;
  bottlenecks: string[];
  sensitivity: string;
  comparison: string;
  evidence: string;
  limitations: string;
  sources?: string[];
  implementation?: string;
  protocol?: string;
  runs?: Numeric;
  date?: string;
}

export interface Observation {
  scenario: string;
  metric: string;
  unit: string;
  statistic: string;
  value?: Numeric;
  low?: Numeric;
  high?: Numeric;
  scope: string;
  samples?: Numeric;
}

export interface Check {
  id: string;
  operations: string[];
  kind: string;
  procedure: string;
  acceptance: string;
  invariants?: string[];
  cases?: string[];
  seed?: Numeric;
}

export interface Case {
  id: string;
  operation: string;
  input: string;
  expected?: string;
  error?: string;
  note?: string;
}

export interface Source {
  id: string;
  kind: string;
  title: string;
  locator: string;
  authors?: string[];
  year?: Numeric;
  note?: string;
}

export interface Review {
  id: string;
  kind: "editorial" | "reproduction";
  reviewer: string;
  date: string;
  result: "pass" | "fail" | "inconclusive";
  report: string;
  independent: boolean;
  implementation?: string;
  language?: string;
  checks?: string[];
}

export interface SpecDocument {
  spec: SpecInfo;
  classification: Classification;
  assessment: Assessment;
  relations?: Relation[];
  contract: Contract;
  parameters?: Parameter[];
  method: Method;
  invariants: Invariant[];
  operations: Operation[];
  complexity: Complexity;
  costs: Cost[];
  performance: PerformanceScenario[];
  observations?: Observation[];
  checks: Check[];
  cases?: Case[];
  sources?: Source[];
  reviews?: Review[];
}

export interface SnapshotRelease {
  id: string;
  version: string;
  format: string;
  title: string;
  status: SpecInfo["status"];
  effectiveStatus: "draft" | "reviewed" | "reproduced" | "withdrawn";
  updated: string;
  license: string;
  canonicalUrl: string;
  formatUrl: string;
  sourcePath: string;
  fileName: string;
  tomlPath: string;
  currentPagePath: string;
  releasePagePath: string;
  bytes: number;
  sha256: string;
  notices: Notice[];
  integerPointers: string[];
  document: SpecDocument;
}

export interface CatalogRecord {
  id: string;
  recommendedVersion: string | null;
  previewVersion: string | null;
  selectedVersion: string | null;
  recommendation: "recommended" | "preview" | "none";
  aliasPath: string;
  aliasTarget: string | null;
  releaseVersions: string[];
  notices: Notice[];
  sourcePath: string;
}

export interface Snapshot {
  schemaVersion: number;
  apiVersion: string;
  specsRepository: string;
  websiteRepository: string;
  specsCommit: string;
  validatorVersion: string;
  format: { edition: string; url: string };
  releases: SnapshotRelease[];
  catalog: CatalogRecord[];
}

export interface DevStatus {
  ok: boolean;
  updatedAt: string;
  diagnostics: string[];
}

export interface SearchRecord {
  id: string;
  title: string;
  aliases: string[];
  version: string | null;
  selected: boolean;
  recommendation: "recommended" | "preview" | "none";
  status: string;
  effectiveStatus: string;
  evidenceBasis: "reproduced" | "editorial-review" | "unreviewed";
  kind: string;
  summary: string;
  problem: string;
  condition: string;
  drawback: string;
  domains: string[];
  tasks: string[];
  techniques: string[];
  execution: string[];
  properties: string[];
  implementation: string;
  reviewStatus: string;
  updated: string;
  pagePath: string;
  releasePagePath: string | null;
  tomlPath: string | null;
  aliasPath: string;
  license: string;
  searchFields: SearchFields;
}

export interface SearchFields {
  title: string;
  aliases: string[];
  tasks: string[];
  techniques: string[];
  domains: string[];
  summary: string;
  applications: string[];
}

export interface SearchIndex {
  schemaVersion: number;
  specsCommit: string;
  records: SearchRecord[];
}

export interface HomeExample {
  query: string;
  expectId: string;
}

export interface FixtureResult {
  found: boolean;
  releaseVersion: string | null;
  input: { x: number[]; k: number } | null;
  expected: number[] | null;
  computed: number[] | null;
  buggy: number[] | null;
  valid: boolean;
  message: string;
}
