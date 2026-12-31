// Authoritative website field reference for Algorithm Specification edition 1.2.
// Not responsible for parsing submissions or replacing the complete standard and validator.
// Rendered by the /formats/1.2/ reference page alongside the generated capability registry.
import {
  FORMAT_SECTIONS as SECTIONS_1_1,
  FORMAT_ROUTE_SECTIONS as ROUTES_1_1,
  fieldAnchor,
  type FieldSection,
} from "./format-1.1.ts";

export { fieldAnchor };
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

let sections = SECTIONS_1_1.map((section) => ({ ...section, fields: [...section.fields] }));
sections = updateField(sections, "spec", "format", {
  rule: "Exactly the quoted string 1.2. Dispatch on this value before applying the closed schema. Older 1.0 and 1.1 files retain their own schemas and routes.",
});
sections = updateField(sections, "spec", "format_url", {
  rule: "Exactly https://algspec.org/formats/1.2/ with the trailing slash. No host, scheme, query or fragment variation.",
});
sections = updateField(sections, "spec", "canonical_url", {
  rule: "Required for every non-draft and every catalog publication; optional only for an unpublished 1.2 draft. If present it must equal https://algspec.org/specs/<id>-<version>.toml exactly. Never inject it into an approved artifact at deployment.",
});
const classificationSection = sections.find((section) => section.id === "classification");
if (classificationSection) {
  classificationSection.intro =
    "Classification dimensions describe the specified variant. Free ID vocabularies remain open; registered terms provide labels and synonyms, and unfamiliar IDs become provisional terms pending editorial review. Arrays are sets, with the first element preferred for display.";
}
const discoverySection: FieldSection = {
  id: "discovery",
  title: "Discovery — [discovery]",
  intro:
    "Optional 1.2 table that lets a reader describe a problem without knowing the algorithm’s name. Supply at least one field when the table is present; omit the table when no phrase is useful. Avoid repetition and claims absent from the specification.",
  fields: [
    {
      name: "problems",
      req: "O",
      type: "Line[]",
      rule: "Short descriptions of desired outcomes, preferably starting with a verb. Searched at problem-phrase weight and boosted when the complete phrase matches.",
    },
    {
      name: "search_terms",
      req: "O",
      type: "Line[]",
      rule: "Phrases people use to search for this technique or problem. Indexed at search-term weight.",
    },
    {
      name: "common_applications",
      req: "O",
      type: "Line[]",
      rule: "Recognizable systems or use cases where the method applies. Indexed at common-application weight.",
    },
  ],
};
const capabilitiesSection: FieldSection = {
  id: "capabilities",
  title: "Capabilities — [capabilities]",
  intro:
    "A typed map of capability keys to Boolean flags. Keys use underscore-separated lowercase tokens and are registered with one stable definition and applicable task IDs in taxonomy/capabilities.json. Omission means unknown; it is never false. Only declare claims established by the contract or procedure.",
  fields: [
    {
      name: "key",
      req: "O",
      type: "Flag",
      rule: "Each key must match [a-z][a-z0-9]*(_[a-z0-9]+)*, be at most 64 ASCII characters, be registered in the capability registry and apply to at least one resolved task of this entry after task synonym resolution. True affirms the proposition; false denies it; absence supplies no evidence.",
    },
  ],
};
const index = sections.findIndex((section) => section.id === "assessment");
if (index >= 0) sections.splice(index, 0, discoverySection, capabilitiesSection);
sections = updateField(sections, "relations", "kind", {
  rule: "One of twelve kinds: superseded-by, supersedes, alternative, variant-of, component-of, uses, complements, derived-from, specialization-of, generalization-of, compared-with or inspired-by. The declaring method points toward its target; reverse labels are generated for navigation only.",
});
sections = updateField(sections, "relations", "entry", {
  rule: "Permanent spec.id of another method. Required at admission for every known catalog target; omit for a genuinely external target. Reject self-links, unresolved IDs, unresolved pins, duplicate kind/entry and duplicate kind/target pairs. A historical name-only record stays valid when a target arrives later and is queued for a reviewed PATCH.",
});
const relationsSection = sections.find((section) => section.id === "relations");
if (relationsSection) {
  relationsSection.intro =
    "Relations place the method relative to alternatives and successors. Target human names remain readable offline; catalog IDs resolve to links. Editorial overlays may add reviewed links for immutable historical releases and are labeled separately from author declarations.";
}
export const FORMAT_SECTIONS: FieldSection[] = sections;
export const FORMAT_ROUTE_SECTIONS = ROUTES_1_1;

export const RELATIONSHIP_SEMANTICS: Array<[string, string, string]> = [
  ["alternative", "A and B compete for a stated task under overlapping conditions.", "Alternative"],
  ["variant-of", "A changes a design choice within B’s method or family.", "Has variant"],
  ["supersedes", "A is preferable to B under the stated conditions.", "Superseded by"],
  ["superseded-by", "B is preferable to A under the stated conditions.", "Supersedes"],
  ["component-of", "A forms part of B’s defined procedure.", "Has component"],
  ["uses", "A employs B as a technique or subroutine.", "Used by"],
  ["complements", "Using A and B together provides a stated benefit.", "Complements"],
  ["derived-from", "A adapts identifiable steps or structure from B.", "Basis for"],
  ["specialization-of", "A restricts B to a narrower problem or input class.", "Generalization of"],
  [
    "generalization-of",
    "A extends B to a wider class while retaining B as a special case.",
    "Specialization of",
  ],
  [
    "compared-with",
    "A published comparison evaluates both methods. Identify the workload, metric and citation.",
    "Compared with",
  ],
  ["inspired-by", "B motivated A without a direct procedural derivation.", "Inspired"],
];

export const DISCOVERY_FIELDS: Array<[string, string, string]> = [
  [
    "spec",
    "Identity — [spec]",
    "format 1.2, exact format_url and canonical_url, immutable id/version, status, license and origin.",
  ],
  [
    "classification",
    "Classification",
    "kind, open domains/tasks/techniques/inputs, enums, aliases, tags and maturity.",
  ],
  [
    "discovery",
    "Discovery",
    "problems, search_terms and common_applications for problem-first search.",
  ],
  [
    "capabilities",
    "Capabilities",
    "typed Boolean map registered against applicable task definitions.",
  ],
  [
    "assessment",
    "Assessment",
    "applications, avoid, strengths, drawbacks, implementation difficulty, failure modes, supersession, selection advice, maintenance and portability.",
  ],
  [
    "relations",
    "Relations",
    "twelve typed relationship kinds with reason, conditions and local source citations.",
  ],
  [
    "contract",
    "Contract",
    "inputs, outputs, preconditions, postconditions, errors, edge cases, freedom and conditional randomness/accuracy/concurrency/persistence.",
  ],
  [
    "parameters",
    "Parameters",
    "typed tunable scalar settings with bounds, choices, defaults and guidance.",
  ],
  [
    "method",
    "Method",
    "state, steps, correctness, pitfalls, optimizations, implementation notes and example.",
  ],
  ["invariants", "Invariants", "stable invariant IDs and statements referenced by operations."],
  ["operations", "Operations", "external operations, behavior and invariant references."],
  ["complexity", "Complexity", "symbols, cost model, space bound and reasoning."],
  ["costs", "Costs", "worst, typical, amortized and auxiliary costs per operation."],
  [
    "performance",
    "Performance and observations",
    "measured, published, analytical or judgment scenarios with workload, environment, bottlenecks, limitations and evidence.",
  ],
  [
    "checks",
    "Checks",
    "procedures, coverage and acceptance criteria, including manual and statistical checks.",
  ],
  ["cases", "Cases", "portable JSON fixture inputs and expected values or portable errors."],
  ["sources", "Sources", "local citation IDs, locators and notes."],
  ["reviews", "Reviews", "editorial and reproduction evidence for this exact release."],
];
