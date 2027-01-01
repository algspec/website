// Checks fragments in rendered pages and authoring guides against the staged HTML IDs.
// Preparation supplies Markdown links and the build verifier supplies the redirect map and pages.
export interface FragmentLink {
  readonly source: string;
  readonly target: string;
  readonly fragment: string;
}

export function latestDocumentationLinks(source: string, markdown: string): FragmentLink[] {
  const links: FragmentLink[] = [];
  const pattern =
    /\]\((?:https:\/\/algspec\.org)?(\/(?:formats|capabilities)\/latest\/)(?:\?[^#\s)]*)?#([^\s)]+)\)/g;
  for (const [, target, fragment] of markdown.matchAll(pattern)) {
    if (target && fragment) links.push({ source, target, fragment });
  }
  return links;
}

export function fragmentProblems(
  links: readonly FragmentLink[],
  pages: ReadonlyMap<string, ReadonlySet<string>>,
  redirects: Readonly<Record<string, string>>,
): string[] {
  const problems: string[] = [];
  for (const { source, target, fragment } of links) {
    const selected = redirects[target];
    const ids = pages.get(selected ?? target);
    if (!ids && !selected) continue;
    if (!ids?.has(fragment)) {
      const detail = selected ? ` (resolved to ${selected})` : "";
      problems.push(`Broken anchor in ${source}: ${target}#${fragment}${detail}`);
    }
  }
  return problems;
}
