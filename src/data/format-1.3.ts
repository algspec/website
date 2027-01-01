// Authoritative website field reference for Algorithm Specification edition 1.3.
// Not responsible for parsing submissions or replacing the complete standard and validator.
// Rendered by the /formats/1.3/ reference page alongside the generated capability registry.
import {
  FORMAT_SECTIONS as SECTIONS_1_2,
  FORMAT_ROUTE_SECTIONS as ROUTES_1_2,
  RELATIONSHIP_SEMANTICS,
  DISCOVERY_FIELDS as DISCOVERY_FIELDS_1_2,
  fieldAnchor,
  type FieldSection,
} from "./format-1.2.ts";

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

let sections: FieldSection[] = SECTIONS_1_2.map((section) => ({
  ...section,
  fields: section.fields.map((field) => ({ ...field })),
}));
sections = updateField(sections, "spec", "format", {
  rule: "Exactly the quoted string 1.3. Dispatch on this value before applying the closed schema. Older 1.0, 1.1 and 1.2 files retain their own schemas and routes.",
});
sections = updateField(sections, "spec", "format_url", {
  rule: "Exactly https://algspec.org/formats/1.3/ with the trailing slash. No host, scheme, query or fragment variation.",
});
sections = updateField(sections, "spec", "canonical_url", {
  rule: "Required for all non-drafts and for every catalog publication; optional only for an unpublished 1.3 draft. If present it must equal https://algspec.org/specs/<id>-<version>.toml exactly. Never inject it into an approved artifact at deployment.",
});
sections = updateField(sections, "spec", "status", {
  rule: "draft, published or withdrawn. A draft is ready to use while awaiting completion of AI testing. Published confirms that an AI agent completed all feasible testing across schema validation, reference implementation, functional, boundary, differential and performance categories. Withdrawn advises against use and requires withdrawal. Select the schema by format before interpreting status.",
});
sections = updateField(sections, "spec", "withdrawal", {
  rule: "Required only when status is withdrawn. Explain the reason and recommended action; forbidden otherwise.",
});
sections = updateField(sections, "classification", "maturity", {
  rule: "experimental, established, historical or unknown. Adoption is separate from release status and validation dates.",
});

const specSection = sections.find((section) => section.id === "spec");
if (specSection) {
  const statusIndex = specSection.fields.findIndex((field) => field.name === "status");
  const inserted = [
    {
      name: "independent_ai_review",
      req: "R" as const,
      type: "BlankDate",
      rule: "Latest successful independent AI review including reproduction, or the exact empty string when none is recorded. A nonempty value must be a quoted Gregorian date in YYYY-MM-DD form and must not exceed spec.updated. An empty value records no validation and does not imply that review is scheduled.",
    },
    {
      name: "human_review",
      req: "R" as const,
      type: "BlankDate",
      rule: "Latest successful human review, or the exact empty string when none is recorded. A nonempty value must be a quoted Gregorian date in YYYY-MM-DD form and must not exceed spec.updated. Human and AI review are independent; neither implies the other.",
    },
  ];
  if (statusIndex >= 0) specSection.fields.splice(statusIndex + 1, 0, ...inserted);
}

const discoverySection = sections.find((section) => section.id === "discovery");
if (discoverySection) {
  discoverySection.intro =
    "Optional 1.3 table that lets a reader describe a problem without knowing the algorithm’s name. Supply at least one field when the table is present; omit the table when no phrase is useful. Avoid repetition and claims absent from the specification.";
}
const capabilitiesSection = sections.find((section) => section.id === "capabilities");
if (capabilitiesSection) {
  capabilitiesSection.intro =
    "A typed map of capability keys to Boolean flags. Keys use underscore-separated lowercase tokens and are registered with one stable definition and applicable task IDs in taxonomy/capabilities.json. Omission means unknown; it is never false. Only declare claims established by the contract or procedure.";
}
const reviewsSection = sections.find((section) => section.id === "reviews");
if (reviewsSection) {
  reviewsSection.intro =
    "Detailed reports of additional validation are optional for every status. Reports concern this exact release and must agree with the summary validation dates. A successful independent AI review report uses kind reproduction, independent true and result pass; human assessment without implementation uses kind editorial. An independent reviewer must not equal an author string.";
  reviewsSection.fields = reviewsSection.fields.map((field) => {
    if (field.name === "reviewer") {
      return {
        ...field,
        rule: "Responsible person, team or AI agent. An independent reviewer must not equal an author string.",
      };
    }
    if (field.name === "checks") {
      return {
        ...field,
        rule: "Required only for reproduction reviews; references checks.id. A passing independent reproduction covers all applicable checks and identifies any exclusions in the report.",
      };
    }
    return field;
  });
}

export const FORMAT_SECTIONS: FieldSection[] = sections;

export const FORMAT_ROUTE_SECTIONS = ROUTES_1_2.map((section) => ({
  ...section,
  intro: section.intro.replace("at /formats/1.1/.", "at /formats/1.3/."),
}));

export const DISCOVERY_FIELDS: Array<[string, string, string]> = DISCOVERY_FIELDS_1_2.map(
  ([id, title, coverage]) =>
    id === "spec"
      ? [
          id,
          title,
          "format 1.3, exact format_url and canonical_url, immutable id/version, status draft/published/withdrawn, independent_ai_review and human_review dates, license and origin.",
        ]
      : id === "reviews"
        ? [
            id,
            title,
            "optional editorial and reproduction reports aligned with the summary validation dates.",
          ]
        : [id, title, coverage],
);
