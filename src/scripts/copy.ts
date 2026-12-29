// Copies explicit text from data-copy-value buttons and reports success or failure accessibly.
// Not responsible for building report text or agent context previews.
// Loaded by components that offer plain copy buttons.
async function copyValue(button: HTMLButtonElement): Promise<void> {
  const value = button.dataset.copyValue ?? "";
  const label = button.dataset.copyLabel ?? "text";
  const feedback = document.querySelector<HTMLElement>(
    `[data-copy-feedback="${button.dataset.copyFeedbackTarget ?? ""}"]`,
  );
  const report = (message: string): void => {
    if (feedback) feedback.textContent = message;
  };
  if (!value) {
    report(`Nothing to copy for ${label}.`);
    return;
  }
  try {
    await navigator.clipboard.writeText(value);
    report(`Copied ${label}.`);
  } catch {
    report(
      `Clipboard access failed for ${label}. Select the nearby text or use the download link instead.`,
    );
  }
}

document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest<HTMLButtonElement>("button[data-copy-value]");
  if (!button) return;
  void copyValue(button);
});
