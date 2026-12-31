// Builds declared, editorial and reverse navigation rows plus additional suggestions from the validated snapshot.
// Not responsible for rendering HTML, changing claims or inferring transitive relationships.
// Used by current, release and contribution views.
import type {
  OverlayEdge,
  RelationshipEdge,
  Snapshot,
  SnapshotRelease,
  SuggestionRecord,
} from "./types.ts";
import { relationKindLabel, reverseLabel } from "./compare-data.ts";

export { relationKindLabel, reverseLabel };

export interface RelationRow {
  kind: string;
  kindLabel: string;
  targetLabel: string;
  targetId: string | null;
  targetVersion: string | null;
  targetHref: string | null;
  reason: string;
  conditions: string | null;
  sources: string[];
  origin: "declared" | "editorial";
  declaringId: string;
  declaringVersion: string;
  declaringPagePath: string;
  pinned: boolean;
}

export interface IncomingRow {
  kind: string;
  reverseLabel: string;
  fromId: string;
  fromVersion: string;
  fromPagePath: string;
  fromTitle: string;
  toId: string;
  toVersion: string | null;
  reason: string;
  conditions: string | null;
  sources: string[];
  origin: "declared" | "editorial";
  withdrawnSource: boolean;
}

function targetHref(snapshot: Snapshot, id: string, version?: string): string | null {
  if (version) {
    return snapshot.releases.some((release) => release.id === id && release.version === version)
      ? `/specs/${id}/${version}/`
      : null;
  }
  return snapshot.catalog.some((record) => record.id === id) ||
    snapshot.releases.some((release) => release.id === id)
    ? `/specs/${id}/`
    : null;
}

export function outgoingForRelease(snapshot: Snapshot, release: SnapshotRelease): RelationRow[] {
  const rows: RelationRow[] = [];
  for (const relation of release.document.relations ?? []) {
    rows.push({
      kind: relation.kind,
      kindLabel: relationKindLabel(relation.kind),
      targetLabel: relation.target,
      targetId: relation.entry ?? null,
      targetVersion: relation.version ?? null,
      targetHref: relation.entry ? targetHref(snapshot, relation.entry, relation.version) : null,
      reason: relation.reason,
      conditions: relation.conditions ?? null,
      sources: relation.sources ?? [],
      origin: "declared",
      declaringId: release.id,
      declaringVersion: release.version,
      declaringPagePath: release.releasePagePath,
      pinned: Boolean(relation.version),
    });
  }
  for (const overlay of snapshot.overlays.filter(
    (edge) => edge.from === release.id && edge.from_version === release.version,
  )) {
    rows.push({
      kind: overlay.kind,
      kindLabel: relationKindLabel(overlay.kind),
      targetLabel: overlay.target ?? overlay.to,
      targetId: overlay.to,
      targetVersion: overlay.to_version ?? null,
      targetHref: targetHref(snapshot, overlay.to, overlay.to_version),
      reason: overlay.reason,
      conditions: overlay.conditions ?? null,
      sources: overlay.sources ?? [],
      origin: "editorial",
      declaringId: release.id,
      declaringVersion: release.version,
      declaringPagePath: release.releasePagePath,
      pinned: Boolean(overlay.to_version),
    });
  }
  return rows;
}

function resolveSourceTitle(snapshot: Snapshot, id: string, version: string): string {
  return (
    snapshot.releases.find((release) => release.id === id && release.version === version)?.title ??
    id
  );
}

function incomingRows(snapshot: Snapshot, edges: RelationshipEdge[]): IncomingRow[] {
  return edges.map((edge) => ({
    kind: edge.kind,
    reverseLabel: reverseLabel(edge.kind),
    fromId: edge.from,
    fromVersion: edge.from_version,
    fromPagePath: `/specs/${edge.from}/${edge.from_version}/`,
    fromTitle: resolveSourceTitle(snapshot, edge.from, edge.from_version),
    toId: edge.to,
    toVersion: edge.to_version ?? null,
    reason: edge.reason,
    conditions: edge.conditions ?? null,
    sources: edge.sources ?? [],
    origin: edge.origin,
    withdrawnSource: Boolean(
      snapshot.releases.find(
        (release) => release.id === edge.from && release.version === edge.from_version,
      )?.effectiveStatus === "withdrawn",
    ),
  }));
}

export function incomingForMethod(snapshot: Snapshot, id: string): IncomingRow[] {
  return incomingRows(
    snapshot,
    snapshot.relationships.filter((edge) => edge.to === id),
  );
}

export function incomingForRelease(
  snapshot: Snapshot,
  id: string,
  version: string,
): { thisRelease: IncomingRow[]; thisMethod: IncomingRow[] } {
  const edges = snapshot.relationships.filter((edge) => edge.to === id);
  return {
    thisRelease: incomingRows(
      snapshot,
      edges.filter((edge) => edge.to_version === version),
    ),
    thisMethod: incomingRows(
      snapshot,
      edges.filter((edge) => edge.to_version === undefined),
    ),
  };
}

export function suggestionsFor(snapshot: Snapshot, id: string): SuggestionRecord[] {
  return snapshot.suggestions[id] ?? [];
}

export function supersessionRelations(
  snapshot: Snapshot,
  release: SnapshotRelease,
): { outgoing: RelationRow[]; incoming: IncomingRow[] } {
  const outgoing = outgoingForRelease(snapshot, release).filter(
    (row) => row.kind === "superseded-by" || row.kind === "supersedes",
  );
  const incoming = incomingForMethod(snapshot, release.id).filter(
    (row) => row.kind === "superseded-by" || row.kind === "supersedes",
  );
  return { outgoing, incoming };
}

export function overlayRows(snapshot: Snapshot): OverlayEdge[] {
  return snapshot.overlays;
}
