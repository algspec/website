// Editor-maintained homepage search suggestions paired with the entry each must surface.
// Not responsible for search ranking or for reading the generated index.
// Checked by the build preparation script and rendered by the homepage.
import type { HomeExample } from "./types.ts";

export const HOME_EXAMPLES: HomeExample[] = [
  { query: "track the first maximum in a moving window", expectId: "sliding-argmax-deque" },
  { query: "skip records that cannot contain a term", expectId: "vector-quotient-filter" },
  { query: "avoid disk reads for absent keys", expectId: "split-block-bloom-filter" },
];
