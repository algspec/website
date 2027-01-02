// Generates the RSS updates feed from public catalog notices and selected release publications.
// Not responsible for authenticating contributors or publishing new data.
// Served at /rss.xml and discovered from every page head.
import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { snapshot, selectedRelease } from "../lib/snapshot.ts";
import type { SnapshotRelease } from "../lib/types.ts";

interface FeedItem {
  title: string;
  description: string;
  link: string;
  pubDate: Date;
}

function dateOf(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function statusLabel(release: SnapshotRelease): string {
  if (release.format !== "1.3" && release.format !== "1.4") {
    return release.effectiveStatus !== release.status
      ? `${release.effectiveStatus} (stored status: ${release.status})`
      : release.effectiveStatus;
  }
  const base =
    release.effectiveStatus === "published"
      ? "Published · AI tested"
      : release.effectiveStatus === "draft"
        ? "Draft · Ready to use"
        : "Withdrawn";
  return release.effectiveStatus !== release.status
    ? `${base} (stored status: ${release.status})`
    : base;
}

export async function GET(context: APIContext) {
  const items: FeedItem[] = [];
  const seen = new Set<string>();
  const selectedReleases: SnapshotRelease[] = [];
  for (const record of snapshot.catalog) {
    const release = selectedRelease(record);
    if (release) {
      selectedReleases.push(release);
      const label =
        record.recommendation === "recommended" ? "Current recommendation" : "Draft preview";
      items.push({
        title: `${label}: ${release.title} ${release.version}`,
        description: `${release.document.spec.summary} Status: ${statusLabel(release)}. Exact release: https://algspec.org${release.releasePagePath}`,
        link: release.releasePagePath,
        pubDate: dateOf(release.updated),
      });
      seen.add(release.releasePagePath);
    }
    for (const notice of record.notices) {
      const release = snapshot.releases.find(
        (item) => item.id === record.id && item.version === notice.version,
      );
      const link = release?.releasePagePath ?? `/specs/${record.id}/`;
      const key = `${link}#${notice.date}#${notice.severity}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        title: `${notice.severity === "withdrawn" ? "Withdrawal" : "Advisory"} notice: ${record.id} ${notice.version}`,
        description: `${notice.reason} Dated ${notice.date}.`,
        link: `${link}#notices`,
        pubDate: dateOf(notice.date),
      });
    }
  }
  for (const release of snapshot.releases) {
    if (release.effectiveStatus === "withdrawn" || release.notices.length > 0) continue;
    if (seen.has(release.releasePagePath)) continue;
    items.push({
      title: `${release.title} ${release.version} (${statusLabel(release)})`,
      description: `${release.document.spec.summary} Exact release: https://algspec.org${release.releasePagePath}`,
      link: release.releasePagePath,
      pubDate: dateOf(release.updated),
    });
  }
  items.sort(
    (a, b) => b.pubDate.getTime() - a.pubDate.getTime() || a.title.localeCompare(b.title, "en"),
  );
  return rss({
    title: "AlgSpec updates",
    description:
      "Public editorial updates: selected releases, draft previews and catalog notices for algorithm specifications.",
    site: context.site ?? "https://algspec.org",
    items,
    customData: "<language>en</language>",
  });
}
