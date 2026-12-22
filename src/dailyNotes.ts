import { App, TFile, normalizePath } from "obsidian";
import { MomentLike, toMoment } from "./date";
import { ensureFolder } from "./utils";
import { openNoteInMainLeaf } from "./openNote";

interface DailyNotesConfig {
  folder?: string;
  format?: string;
  template?: string;
}

interface InternalPluginsShape {
  plugins?: Record<string, { enabled?: boolean; instance?: { options?: DailyNotesConfig } }>;
}

interface PeriodicNotesPluginShape {
  getPeriodicNote?: (granularity: "day", date: MomentLike) => TFile | null;
  createPeriodicNote?: (
    granularity: "day",
    date: MomentLike
  ) => Promise<TFile>;
}

export function isCoreDailyNotesEnabled(app: App): boolean {
  const internal = (app as unknown as { internalPlugins?: InternalPluginsShape }).internalPlugins;
  return Boolean(internal?.plugins?.["daily-notes"]?.enabled);
}

export function isPeriodicNotesEnabled(app: App): boolean {
  return getPeriodicNotesPlugin(app) !== null;
}

function isPeriodicNotesPlugin(value: unknown): value is PeriodicNotesPluginShape {
  return (
    typeof value === "object" &&
    value !== null &&
    ("getPeriodicNote" in value || "createPeriodicNote" in value)
  );
}

function getPeriodicNotesPlugin(app: App): PeriodicNotesPluginShape | null {
  const plugins = (
    app as unknown as { plugins?: { plugins?: Record<string, unknown> } }
  ).plugins?.plugins;
  const periodicNotes = plugins?.["periodic-notes"];
  return isPeriodicNotesPlugin(periodicNotes) ? periodicNotes : null;
}

export async function getDailyNotesConfig(app: App): Promise<DailyNotesConfig> {
  // Prefer the live core plugin options when available.
  const internal = (app as unknown as { internalPlugins?: InternalPluginsShape }).internalPlugins;
  const live = internal?.plugins?.["daily-notes"]?.instance?.options;
  if (live && typeof live === "object") {
    return { folder: live.folder, format: live.format, template: live.template };
  }

  // Fall back to the vault's daily-notes.json.
  try {
    const raw = await app.vault.adapter.read(`${app.vault.configDir}/daily-notes.json`);
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return {
        folder: readString(parsed, "folder"),
        format: readString(parsed, "format"),
        template: readString(parsed, "template"),
      };
    }
  } catch {
    // Ignore: use defaults below.
  }
  return {};
}

function readString(source: object, key: string): string | undefined {
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

/**
 * Opens today's daily note, creating it first when missing.
 *
 * The note file is resolved and created here, then opened through
 * `openNoteInMainLeaf`, so an already-open daily note tab is focused instead of
 * being opened a second time.
 */
export async function openTodaysDailyNote(app: App): Promise<void> {
  const now = toMoment();

  // 1. Periodic Notes, when enabled, owns the daily note format/folder/template.
  const periodicNotes = getPeriodicNotesPlugin(app);
  if (periodicNotes?.getPeriodicNote) {
    let file: TFile | null = periodicNotes.getPeriodicNote("day", now);
    if (!file && periodicNotes.createPeriodicNote) {
      try {
        file = await periodicNotes.createPeriodicNote("day", now);
      } catch (error) {
        file = periodicNotes.getPeriodicNote("day", now);
        if (!file) throw error;
      }
    }
    if (file instanceof TFile) {
      await openNoteInMainLeaf(app, file);
      return;
    }
  }

  // 2. Core Daily Notes: never create or open a daily note while daily notes is disabled.
  if (!isCoreDailyNotesEnabled(app)) {
    throw new Error(
      "Daily notes is disabled in Obsidian. Enable the Daily notes core plugin or Periodic Notes to use this action."
    );
  }

  const config = await getDailyNotesConfig(app);
  const folder = (config.folder ?? "").trim().replace(/^\/+|\/+$/g, "");
  const format = (config.format ?? "").trim() || "YYYY-MM-DD";
  const fileName = now.format(format);
  const path = normalizePath([folder, `${fileName}.md`].filter(Boolean).join("/"));

  let file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) {
    if (folder) await ensureFolder(app, folder);

    let content = "";
    if (config.template) {
      const templatePath = normalizePath(
        config.template.toLowerCase().endsWith(".md")
          ? config.template
          : `${config.template}.md`
      );
      const template = app.vault.getAbstractFileByPath(templatePath);
      if (template instanceof TFile) {
        content = renderDailyTemplate(await app.vault.read(template), fileName, now);
      }
    }

    try {
      file = await app.vault.create(path, content);
    } catch (error) {
      const existing = app.vault.getAbstractFileByPath(path);
      if (existing instanceof TFile) file = existing;
      else throw error;
    }
  }

  if (!(file instanceof TFile)) {
    throw new Error(`Could not create or find today's daily note at ${path}`);
  }
  await openNoteInMainLeaf(app, file);
}

/** Supports the core Templates/Daily Notes placeholders: {{date}}, {{time}}, {{title}}. */
function renderDailyTemplate(
  content: string,
  title: string,
  now: MomentLike
): string {
  return content
    .replace(/\{\{\s*date(?::([^}]+))?\s*\}\}/gi, (_match, format: string | undefined) =>
      now.format((format ?? "YYYY-MM-DD").trim())
    )
    .replace(/\{\{\s*time(?::([^}]+))?\s*\}\}/gi, (_match, format: string | undefined) =>
      now.format((format ?? "HH:mm").trim())
    )
    .replace(/\{\{\s*title\s*\}\}/gi, title);
}
