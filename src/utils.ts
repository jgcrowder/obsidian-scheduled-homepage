import { App, normalizePath } from "obsidian";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function ensureFolder(app: App, folder: string): Promise<void> {
  const normalized = normalizePath(folder.trim());
  if (!normalized || normalized === "/" || normalized === ".") return;
  if (app.vault.getAbstractFileByPath(normalized)) return;

  const slash = normalized.lastIndexOf("/");
  if (slash > 0) {
    await ensureFolder(app, normalized.slice(0, slash));
  }
  await app.vault.createFolder(normalized).catch(() => undefined);
}
