// Updates the agent-context preview, character count and download, and copies exactly the previewed text locally.
// Not responsible for the context contents or for any network transfer.
// Loaded only on pages that render AgentCopy.astro.
interface AgentContextData {
  full: string;
  short: string;
  instruction: string;
}

const dataNode = document.querySelector<HTMLScriptElement>("#agent-context-data");
if (dataNode) {
  const data = JSON.parse(dataNode.textContent ?? "{}") as AgentContextData;
  const mode = document.querySelector<HTMLSelectElement>("#agent-context-mode");
  const instruction = document.querySelector<HTMLInputElement>("#agent-context-instruction");
  const preview = document.querySelector<HTMLPreElement>("#agent-context-preview");
  const count = document.querySelector<HTMLElement>("#agent-context-count");
  const feedback = document.querySelector<HTMLElement>("#agent-context-feedback");
  const download = document.querySelector<HTMLAnchorElement>("#agent-context-download");
  const copyButton = document.querySelector<HTMLButtonElement>("#agent-context-copy");
  let blobUrl: string | null = null;

  const currentText = (): string => {
    const base = mode?.value === "short" ? data.short : data.full;
    return instruction?.checked ? `${base}\n${data.instruction}` : base;
  };

  const refresh = (): void => {
    const text = currentText();
    if (preview) preview.textContent = text;
    if (count) count.textContent = [...text].length.toLocaleString("en-US");
    if (download) {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
      download.href = blobUrl;
    }
  };

  mode?.addEventListener("change", refresh);
  instruction?.addEventListener("change", refresh);
  refresh();

  async function copyContext(
    text: string,
    target: HTMLElement | null,
    sourcePreview: HTMLElement | null,
  ): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      if (target) target.textContent = "Copied the previewed implementation context.";
    } catch {
      if (sourcePreview) {
        const range = document.createRange();
        range.selectNodeContents(sourcePreview);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      if (target) {
        target.textContent =
          "Clipboard access failed. The preview text is selected for manual copying; use the download link if the selection is lost.";
      }
    }
  }

  copyButton?.addEventListener("click", () => {
    void copyContext(currentText(), feedback, preview);
  });

  document
    .querySelectorAll<HTMLButtonElement>("button[data-copy-agent-context]")
    .forEach((button) => {
      button.addEventListener("click", () => {
        const targetId = button.dataset.copyFeedbackTarget ?? "";
        const target = targetId ? document.querySelector<HTMLElement>(`#${targetId}`) : feedback;
        void copyContext(data.full, target, preview);
      });
    });
}
