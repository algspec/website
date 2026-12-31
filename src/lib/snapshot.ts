// Loads the validated snapshot as typed data and resolves catalog selections and paths.
// Not responsible for validating the snapshot schema beyond a boundary check.
// Used by Astro pages, build helpers and browser-data generators.
import rawSnapshot from "../../build/snapshot/snapshot.json";
import rawDevStatus from "../../build/snapshot/dev-status.json";
import type {
  CatalogRecord,
  DevStatus,
  Notice,
  ReleaseKeyParts,
  Snapshot,
  TaskRecord,
  SnapshotRelease,
  SpecDocument,
} from "./types.ts";

const snapshotValue = rawSnapshot as unknown as Snapshot;

if (snapshotValue.schemaVersion !== 2) {
  throw new Error(`Unsupported snapshot schema version: ${String(snapshotValue.schemaVersion)}`);
}

export const snapshot: Snapshot = snapshotValue;
export const devStatus: DevStatus = rawDevStatus as unknown as DevStatus;

export function releaseKey(id: string, version: string): string {
  return `${id}@${version}`;
}

export function parseReleaseKey(value: string): ReleaseKeyParts | null {
  const separator = value.lastIndexOf("@");
  if (separator <= 0 || separator === value.length - 1) return null;
  const id = value.slice(0, separator);
  const version = value.slice(separator + 1);
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id)) return null;
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return null;
  return { id, version };
}

export function releasesFor(id: string): SnapshotRelease[] {
  return snapshot.releases
    .filter((release) => release.id === id)
    .sort((a, b) => compareVersions(b.version, a.version));
}

export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return a.localeCompare(b);
}

export function getRelease(id: string, version: string): SnapshotRelease | null {
  return (
    snapshot.releases.find((release) => release.id === id && release.version === version) ?? null
  );
}

export function getCatalog(id: string): CatalogRecord | null {
  return snapshot.catalog.find((record) => record.id === id) ?? null;
}

export function selectedRelease(record: CatalogRecord): SnapshotRelease | null {
  return record.selectedVersion === null ? null : getRelease(record.id, record.selectedVersion);
}

export function recommendedRelease(record: CatalogRecord): SnapshotRelease | null {
  return record.recommendedVersion === null
    ? null
    : getRelease(record.id, record.recommendedVersion);
}

export function previewRelease(record: CatalogRecord): SnapshotRelease | null {
  return record.previewVersion === null ? null : getRelease(record.id, record.previewVersion);
}

export function noticesFor(release: SnapshotRelease): Notice[] {
  return release.notices;
}

export function hasWithdrawal(release: SnapshotRelease): boolean {
  return (
    release.effectiveStatus === "withdrawn" ||
    release.notices.some((notice) => notice.severity === "withdrawn")
  );
}

export function documentFor(release: SnapshotRelease): SpecDocument {
  return release.document;
}

export function snapshotId(): string {
  return snapshot.snapshot;
}

export function taskFor(id: string): TaskRecord | null {
  const canonical = snapshot.taskSynonyms[id] ?? id;
  return snapshot.tasks.find((task) => task.id === canonical) ?? null;
}

export function taxonomyFor(dimension: string, key: string) {
  const canonical = snapshot.taskSynonyms[key] ?? key;
  return (
    snapshot.taxonomy.terms.find(
      (term) => term.dimension === dimension && term.key === canonical,
    ) ?? null
  );
}

export function capabilityDefinition(key: string) {
  return snapshot.taxonomy.capabilities.find((item) => item.key === key) ?? null;
}

export function relationshipsFor(id: string, releaseVersion?: string) {
  const outgoing = snapshot.relationships.filter((edge) => edge.from === id);
  const incoming = snapshot.relationships.filter(
    (edge) =>
      edge.to === id &&
      edge.to_version !== undefined &&
      releaseVersion !== undefined &&
      edge.to_version === releaseVersion,
  );
  const methodIncoming = snapshot.relationships.filter(
    (edge) => edge.to === id && !edge.to_version,
  );
  return { outgoing, incoming, methodIncoming };
}

export function sourceRepositoryUrl(release: SnapshotRelease): string {
  return `https://github.com/algspec/specs/blob/${snapshot.specsCommit}/${release.sourcePath}`;
}

export function historyUrl(id: string): string {
  return `https://github.com/algspec/specs/commits/${snapshot.specsCommit}/entries/${id}`;
}

export function issueUrl(repository: "specs" | "website", template?: string): string {
  const base = `https://github.com/algspec/${repository}/issues/new/choose`;
  if (!template) return base;
  return `https://github.com/algspec/${repository}/issues/new?template=${encodeURIComponent(template)}`;
}
