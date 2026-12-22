import {
  App,
  TFile,
  getFrontMatterInfo,
  normalizePath,
  parseYaml,
  stringifyYaml,
} from "obsidian";
import { DAY_CODES, DEFAULT_SETTINGS, Rule, createRule } from "./types";
import { errorMessage, ensureFolder } from "./utils";
import { parseTime } from "./matching";

/** Serializes rules into YAML frontmatter content (without the --- fences). */
export function serializeRules(rules: Rule[]): string {
  const data = {
    rules: rules.map((rule) => ({
      name: rule.name,
      days: rule.days.map((day) => DAY_CODES[day]).filter(Boolean),
      all_day: rule.allDay,
      start: rule.start,
      end: rule.end,
      action: rule.action === "daily" ? "daily-note" : "open-note",
      note: rule.action === "note" ? rule.note : "",
    })),
  };
  return stringifyYaml(data);
}

/** Parses rule frontmatter (the inner YAML, with or without --- fences). */
export function parseRulesYaml(yaml: string): Rule[] {
  const cleaned = yaml
    .replace(/^\s*---\s*\r?\n?/, "")
    .replace(/\r?\n?---\s*$/, "");

  let data: unknown;
  try {
    data = parseYaml(cleaned);
  } catch (error) {
    throw new Error(`Invalid YAML in rules note: ${errorMessage(error)}`);
  }

  const rulesRaw =
    data && typeof data === "object" && Array.isArray((data as { rules?: unknown }).rules)
      ? ((data as { rules: unknown[] }).rules)
      : null;
  if (!rulesRaw) {
    throw new Error("Rules note frontmatter must contain a 'rules' list.");
  }

  return rulesRaw.map((raw, index) => normalizeImportedRule(raw, index));
}

function normalizeImportedRule(raw: unknown, index: number): Rule {
  if (!raw || typeof raw !== "object") {
    throw new Error(`Rule #${index + 1} must be a mapping.`);
  }
  const obj = raw as Record<string, unknown>;
  const allDayRaw = obj.all_day ?? obj.allDay ?? obj["all-day"];
  let allDay = allDayRaw === true || allDayRaw === "true";

  let start = normalizeTimeValue(obj.start, "08:00");
  let end = normalizeTimeValue(obj.end, "17:00");

  if (!allDay && start === "00:00" && end === "24:00") {
    allDay = true;
  }
  if (start === "24:00") start = "23:59";
  if (end === "24:00") end = "23:59";

  const name =
    typeof obj.name === "string" && obj.name.trim()
      ? obj.name.trim()
      : `Rule ${index + 1}`;
  const note = typeof obj.note === "string" ? obj.note.trim() : "";

  return createRule({
    name,
    days: normalizeDays(obj.days ?? obj.day),
    allDay,
    start,
    end,
    action: normalizeAction(obj.action),
    note,
  });
}

function normalizeAction(value: unknown): "note" | "daily" {
  if (typeof value !== "string") return "note";
  const action = value.trim().toLowerCase();
  if (
    action === "daily" ||
    action === "daily-note" ||
    action === "daily_note" ||
    action === "open-daily-note"
  ) {
    return "daily";
  }
  return "note";
}

function normalizeTimeValue(value: unknown, fallback: string): string {
  if (typeof value !== "string" && typeof value !== "number") return fallback;
  const raw = String(value).trim();
  if (raw === "24:00") return "24:00";
  if (parseTime(raw) === null) return fallback;
  const [hours, minutes] = raw.split(":");
  return `${hours.padStart(2, "0")}:${minutes}`;
}

function normalizeDays(value: unknown): number[] {
  const result = new Set<number>();

  const add = (item: unknown): void => {
    if (typeof item === "number") {
      if (Number.isInteger(item) && item >= 0 && item <= 6) result.add(item);
      return;
    }
    if (typeof item !== "string") return;
    for (const part of item.split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)) {
      const asNumber = Number(part);
      if (Number.isInteger(asNumber) && asNumber >= 0 && asNumber <= 6) {
        result.add(asNumber);
        continue;
      }
      const index = DAY_CODES.indexOf(part.slice(0, 3) as (typeof DAY_CODES)[number]);
      if (index >= 0) result.add(index);
    }
  };

  if (Array.isArray(value)) value.forEach(add);
  else add(value);

  return [...result].sort((a, b) => a - b);
}

function rulesNotePath(rawPath: string): string {
  return normalizePath(rawPath.trim() || DEFAULT_SETTINGS.rulesNotePath);
}

/** Writes the rules into the note's YAML frontmatter, preserving the note body. */
export async function exportRulesToNote(
  app: App,
  rules: Rule[],
  rawPath: string
): Promise<string> {
  const path = rulesNotePath(rawPath);
  const yaml = serializeRules(rules);
  const defaultBody = [
    "",
    "# Scheduled Homepage Rules",
    "",
    "The YAML frontmatter above is managed by the **Scheduled Homepage** plugin.",
    "Edit rules in Obsidian's settings (Settings → Scheduled Homepage), then click **Export rules to note**.",
    "To restore rules from this note, edit the YAML and click **Import rules from note** in the plugin settings.",
    "",
  ].join("\n");

  const existing = app.vault.getAbstractFileByPath(path);
  let body = defaultBody;
  if (existing instanceof TFile) {
    const content = await app.vault.read(existing);
    const info = getFrontMatterInfo(content);
    body = info.exists ? content.slice(info.contentStart) : `\n${content}`;
  }

  const text = `---\n${yaml}---\n${body}`;
  if (existing instanceof TFile) {
    await app.vault.modify(existing, text);
  } else {
    const slash = path.lastIndexOf("/");
    if (slash > 0) await ensureFolder(app, path.slice(0, slash));
    await app.vault.create(path, text);
  }
  return path;
}

/** Reads rules from the note's YAML frontmatter. Throws on missing/invalid data. */
export async function importRulesFromNote(app: App, rawPath: string): Promise<Rule[]> {
  const path = rulesNotePath(rawPath);
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) {
    throw new Error(`Rules note not found: ${path}`);
  }
  const content = await app.vault.read(file);
  const info = getFrontMatterInfo(content);
  if (!info.exists) {
    throw new Error("Rules note has no YAML frontmatter.");
  }
  return parseRulesYaml(info.frontmatter);
}
