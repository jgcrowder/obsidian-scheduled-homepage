import { App, FileView, TFile, WorkspaceLeaf, normalizePath } from "obsidian";

/** Resolves a vault-relative note path, adding ".md" when needed. */
export function resolveNote(app: App, rawPath: string): TFile | null {
  const trimmed = rawPath.trim();
  if (!trimmed) return null;

  const normalized = normalizePath(trimmed);
  const direct = app.vault.getAbstractFileByPath(normalized);
  if (direct instanceof TFile) return direct;

  if (!normalized.toLowerCase().endsWith(".md")) {
    const withExtension = app.vault.getAbstractFileByPath(`${normalized}.md`);
    if (withExtension instanceof TFile) return withExtension;
  }
  return null;
}

/**
 * Returns the vault path of the note shown in a leaf.
 *
 * Background tabs can use deferred views, where `view.file` is not populated
 * until the tab is activated. The leaf's serialized view state still records
 * the file path, so we check both.
 */
function getLeafNotePath(leaf: WorkspaceLeaf): string | null {
  const view = leaf.view;
  if (view instanceof FileView && view.file) {
    return normalizePath(view.file.path);
  }

  try {
    const viewState = leaf.getViewState();
    const stateFile = viewState.state?.file;
    if (typeof stateFile === "string" && stateFile) {
      return normalizePath(stateFile);
    }
  } catch {
    // Fall through to the view's own state below.
  }

  try {
    const viewState = view.getState() as { file?: unknown } | null | undefined;
    if (viewState && typeof viewState.file === "string" && viewState.file) {
      return normalizePath(viewState.file);
    }
  } catch {
    // Not all views expose state.
  }

  return null;
}

/**
 * Focuses an existing tab when the note is already open; otherwise opens it in
 * the active main leaf (replacing that tab's current note).
 */
export async function openNoteInMainLeaf(app: App, file: TFile): Promise<void> {
  const targetPath = normalizePath(file.path);
  const matchingLeaves: WorkspaceLeaf[] = [];

  app.workspace.iterateAllLeaves((leaf) => {
    const openPath = getLeafNotePath(leaf);
    if (openPath && openPath === targetPath) {
      matchingLeaves.push(leaf);
    }
  });

  if (matchingLeaves.length > 0) {
    const existingLeaf = matchingLeaves[0];
    // revealLeaf brings the tab to the foreground, uncollapses sidebars, and
    // loads a deferred view so the note is ready when focused.
    if (typeof app.workspace.revealLeaf === "function") {
      await app.workspace.revealLeaf(existingLeaf);
    }
    app.workspace.setActiveLeaf(existingLeaf, { focus: true });
    return;
  }

  const leaf = app.workspace.getLeaf(false);
  await leaf.openFile(file);
}
