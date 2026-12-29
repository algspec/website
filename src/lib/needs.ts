// Loads the editor-maintained genuine-needs list copied from the specs checkout.
// Not responsible for selecting which task to display or for accepting contributions.
// Used by the homepage and /needs/ page.
import rawTasks from "../../build/generated/needs/open-tasks.json";

export interface EditorNeed {
  id: string;
  title: string;
  kind: string;
  algorithmId: string;
  version: string;
  detail: string;
  needs: string;
}

interface NeedsFile {
  schemaVersion: number;
  tasks: EditorNeed[];
}

const data = rawTasks as unknown as NeedsFile;

export const editorNeeds: EditorNeed[] = Array.isArray(data.tasks) ? data.tasks : [];

export function rotatedNeed(dayIndex: number): EditorNeed | null {
  if (editorNeeds.length === 0) return null;
  const index = ((dayIndex % editorNeeds.length) + editorNeeds.length) % editorNeeds.length;
  return editorNeeds[index] ?? null;
}

export function needHref(need: EditorNeed): string {
  const intent =
    need.kind === "reproduce"
      ? "reproduce"
      : need.kind === "counterexample"
        ? "counterexample"
        : need.kind === "measurements"
          ? "evidence"
          : "correction";
  return `/contribute/?${new URLSearchParams({ intent, id: need.algorithmId, version: need.version, section: "needs" }).toString()}#report-form`;
}
