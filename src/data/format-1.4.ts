// Authoritative website field reference for Algorithm Specification edition 1.4.
// Not responsible for parsing submissions or replacing the complete standard and validator.
// Rendered by the /formats/1.4/ reference page alongside the generated capability registry.
import {
  FORMAT_SECTIONS as SECTIONS_1_3,
  FORMAT_ROUTE_SECTIONS as ROUTES_1_3,
  RELATIONSHIP_SEMANTICS,
  DISCOVERY_FIELDS as DISCOVERY_FIELDS_1_3,
  fieldAnchor,
  type FieldSection,
} from "./format-1.3.ts";

export { fieldAnchor, RELATIONSHIP_SEMANTICS };
export type { FieldSection };

function updateField(
  sections: FieldSection[],
  sectionId: string,
  fieldName: string,
  update: Partial<FieldSection["fields"][number]>,
): FieldSection[] {
  return sections.map((section) =>
    section.id !== sectionId
      ? section
      : {
          ...section,
          fields: section.fields.map((field) =>
            field.name === fieldName ? { ...field, ...update } : field,
          ),
        },
  );
}

let sections: FieldSection[] = SECTIONS_1_3.map((section) => ({
  ...section,
  fields: section.fields.map((field) => ({ ...field })),
}));
sections = updateField(sections, "spec", "format", {
  rule: "Exactly the quoted string 1.4. Dispatch on this value before applying the closed schema. Older 1.0, 1.1, 1.2 and 1.3 files retain their own schemas and routes.",
});
sections = updateField(sections, "spec", "format_url", {
  rule: "Exactly https://algspec.org/formats/1.4/ with the trailing slash. No host, scheme, query or fragment variation.",
});
sections = updateField(sections, "spec", "canonical_url", {
  rule: "Required for all non-drafts and for every catalog publication; optional only for an unpublished 1.4 draft. If present it must equal https://algspec.org/specs/<id>-<version>.toml exactly. Never inject it into an approved artifact at deployment.",
});
sections = updateField(sections, "spec", "status", {
  rule: "draft, published or withdrawn. A draft is ready to use while awaiting completion of AI testing. Published confirms that an AI agent completed all feasible testing across schema validation, reference implementation, functional, boundary, differential and performance categories. Withdrawn advises against use and requires withdrawal. Select the schema by format before interpreting status.",
});
const classificationSection = sections.find((section) => section.id === "classification");
if (classificationSection) {
  classificationSection.intro =
    "Classification dimensions describe the specified variant. Entries whose properties include randomized belong to the dedicated Randomized and Probabilistic Algorithms category and supply the required [randomness] table in format 1.4; deterministic entries forbid it. Free ID vocabularies remain open; registered terms provide labels and synonyms, and unfamiliar IDs become provisional terms pending editorial review.";
}
const randomnessSection: FieldSection = {
  id: "randomness",
  title: "Randomness — [randomness]",
  intro:
    "Machine-readable profile of the Randomized and Probabilistic Algorithms category. Present exactly when classification.properties includes randomized; forbidden otherwise. Every field is required and duplicate array values are rejected. The prose in contract.randomness remains required and explains distributions and independence assumptions.",
  fields: [
    {
      name: "result_correctness",
      req: "R",
      type: "Enum",
      rule: "exact, approximate, one-sided-error or two-sided-error. Exact always returns the specified answer. Approximate returns an answer within a stated error bound. One-sided error permits an error in one outcome direction; two-sided error permits errors in either direction. exact conflicts with classification.properties approximate; any other value conflicts with exact.",
    },
    {
      name: "randomness_phase",
      req: "R",
      type: "Enum[]",
      rule: "Nonempty subset of construction, query, update, continuous. Randomness applies while building state, answering a query, mutating state or throughout ongoing stream or background processing.",
    },
    {
      name: "runtime_guarantee",
      req: "R",
      type: "Enum",
      rule: "worst-case, expected, high-probability or amortized. Bounds every execution, the average over random choices, time with a stated probability, or a sequence of operations.",
    },
    {
      name: "space_guarantee",
      req: "R",
      type: "Enum",
      rule: "fixed, bounded, expected or high-probability. Describes a configured budget, a hard upper bound, average storage over random choices, or storage held with a stated probability.",
    },
    {
      name: "failure_detection",
      req: "R",
      type: "Enum",
      rule: "detectable, undetectable or impossible. The method can signal a randomized failure, failure can occur without a reliable signal, or the contract admits no failure of the relevant kind so detection is unnecessary.",
    },
    {
      name: "failure_recovery",
      req: "R",
      type: "Enum[]",
      rule: "Nonempty subset of retry, rebuild, fallback, accept-error. Repeat the randomized attempt, reconstruct derived state, switch to a deterministic or alternative procedure, or return error or approximation without recovery.",
    },
    {
      name: "reproducibility",
      req: "R",
      type: "Enum",
      rule: "deterministic-seed or nondeterministic. A deterministic seed reproduces all random choices from the documented seed and inputs within the declared environment; nondeterministic makes no seed-replay guarantee.",
    },
    {
      name: "error_configurability",
      req: "R",
      type: "Enum",
      rule: "fixed, configurable or adaptive. Error parameters are prescribed by the specification, chosen by the caller before use, or adjusted from observed data or workload.",
    },
  ],
};
const index = sections.findIndex((section) => section.id === "assessment");
if (index >= 0) sections.splice(index, 0, randomnessSection);
else sections.push(randomnessSection);

export const FORMAT_SECTIONS: FieldSection[] = sections;

export const FORMAT_ROUTE_SECTIONS = ROUTES_1_3.map((section) => ({
  ...section,
  intro: section.intro.replace("at /formats/1.1/.", "at /formats/1.4/."),
}));

export const DISCOVERY_FIELDS: Array<[string, string, string]> = [
  ...DISCOVERY_FIELDS_1_3.map(([id, title, coverage]): [string, string, string] =>
    id === "spec"
      ? [
          id,
          title,
          "format 1.4, exact format_url and canonical_url, immutable id/version, status draft/published/withdrawn, independent_ai_review and human_review dates, license and origin.",
        ]
      : [id, title, coverage],
  ),
  [
    "randomness",
    "Randomness profile",
    "conditional machine-readable result correctness, randomness phase, runtime and space guarantees, failure detection and recovery, reproducibility and error configurability for the Randomized and Probabilistic Algorithms category.",
  ],
];
