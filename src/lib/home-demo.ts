// Validates the sliding-argmax tie fixture used by the homepage against its selected release.
// Not responsible for rendering or for editing release fixtures.
// Imported by the homepage and by the pre-build home demonstration check.
import type { CatalogRecord, FixtureResult, Snapshot, SnapshotRelease } from "./types.ts";

export const DEMO_ID = "sliding-argmax-deque";
export const DEMO_CASE_ID = "tie";

export function slidingArgmax(x: number[], k: number, popEqual: boolean): number[] {
  if (!Number.isInteger(k) || k <= 0) return [];
  const deque: number[] = [];
  const output: number[] = [];
  for (let index = 0; index < x.length; index += 1) {
    if (index >= k) {
      while (deque.length > 0 && (deque[0] ?? 0) <= index - k) deque.shift();
    }
    while (deque.length > 0) {
      const backIndex = deque[deque.length - 1] ?? 0;
      const backValue = x[backIndex] ?? 0;
      const currentValue = x[index] ?? 0;
      const shouldPop = popEqual ? backValue <= currentValue : backValue < currentValue;
      if (!shouldPop) break;
      deque.pop();
    }
    deque.push(index);
    if (index >= k - 1) {
      const front = deque[0];
      if (front !== undefined) output.push(front);
    }
  }
  return output;
}

function readCase(release: SnapshotRelease): FixtureResult {
  const fixture = release.document.cases?.find((item) => item.id === DEMO_CASE_ID);
  if (!fixture) {
    return {
      found: false,
      releaseVersion: release.version,
      input: null,
      expected: null,
      computed: null,
      buggy: null,
      valid: false,
      message: `Fixture "${DEMO_CASE_ID}" is missing from ${release.id}@${release.version}; the demonstration needs editorial review.`,
    };
  }
  try {
    const input = JSON.parse(fixture.input) as { x?: unknown; k?: unknown };
    const expected =
      fixture.expected === undefined ? null : (JSON.parse(fixture.expected) as unknown);
    const validInput =
      Array.isArray(input.x) &&
      input.x.every((value) => typeof value === "number" && Number.isInteger(value)) &&
      typeof input.k === "number" &&
      Number.isInteger(input.k) &&
      input.k > 0;
    const validExpected =
      Array.isArray(expected) && expected.every((value) => typeof value === "number");
    if (!validInput || !validExpected)
      throw new Error("fixture shape is not a scan input and index array");
    const x = input.x as number[];
    const k = input.k as number;
    const expectedIndices = expected as number[];
    const computed = slidingArgmax(x, k, false);
    const buggy = slidingArgmax(x, k, true);
    const matchesExpected = JSON.stringify(computed) === JSON.stringify(expectedIndices);
    const isDocumentedCase = JSON.stringify(x) === JSON.stringify([5, 5, 1]) && k === 2;
    const valid = matchesExpected && isDocumentedCase;
    return {
      found: true,
      releaseVersion: release.version,
      input: { x, k },
      expected: expectedIndices,
      computed,
      buggy,
      valid,
      message: valid
        ? "Fixture verified against the selected release."
        : `Fixture "${DEMO_CASE_ID}" no longer matches the documented demonstration; flag it for editorial review.`,
    };
  } catch (error) {
    return {
      found: true,
      releaseVersion: release.version,
      input: null,
      expected: null,
      computed: null,
      buggy: null,
      valid: false,
      message: `Fixture "${DEMO_CASE_ID}" could not be read: ${error instanceof Error ? error.message : "invalid JSON"}.`,
    };
  }
}

function localCatalog(snapshotData: Snapshot, id: string): CatalogRecord | null {
  return snapshotData.catalog.find((record) => record.id === id) ?? null;
}

function localRelease(snapshotData: Snapshot, id: string, version: string): SnapshotRelease | null {
  return (
    snapshotData.releases.find((release) => release.id === id && release.version === version) ??
    null
  );
}

function localSelected(snapshotData: Snapshot, catalog: CatalogRecord): SnapshotRelease | null {
  return catalog.selectedVersion === null
    ? null
    : localRelease(snapshotData, catalog.id, catalog.selectedVersion);
}

export function validateHomeDemo(snapshotData: Snapshot): FixtureResult {
  const catalog = localCatalog(snapshotData, DEMO_ID);
  if (!catalog) {
    return {
      found: false,
      releaseVersion: null,
      input: null,
      expected: null,
      computed: null,
      buggy: null,
      valid: false,
      message: "No catalog record exists for the homepage demonstration.",
    };
  }
  const release = localSelected(snapshotData, catalog);
  if (!release) {
    return {
      found: false,
      releaseVersion: null,
      input: null,
      expected: null,
      computed: null,
      buggy: null,
      valid: false,
      message: "No selected release exists for the homepage demonstration.",
    };
  }
  return readCase(release);
}
