export type RuleAction = "note" | "daily";

export interface Rule {
  id: string;
  name: string;
  /** 0 = Sunday, 1 = Monday, ... 6 = Saturday */
  days: number[];
  allDay: boolean;
  /** Local time "HH:mm", inclusive. Ignored when allDay is true. */
  start: string;
  /** Local time "HH:mm", exclusive. Ignored when allDay is true. */
  end: string;
  action: RuleAction;
  /** Vault-relative path for the "note" action (with or without .md). */
  note: string;
}

export interface ScheduledHomepageSettings {
  rules: Rule[];
  rulesNotePath: string;
}

export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;

export const DAY_CODES = [
  "sun",
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
] as const;

export const DEFAULT_SETTINGS: ScheduledHomepageSettings = {
  rules: [],
  rulesNotePath: "Scheduled Homepage Rules.md",
};

export function createRule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: "New rule",
    days: [1, 2, 3, 4, 5],
    allDay: false,
    start: "08:00",
    end: "17:00",
    action: "note",
    note: "",
    ...overrides,
  };
}

export function normalizeStoredRule(raw: unknown): Rule {
  const base = createRule();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const days = Array.isArray(obj.days)
    ? obj.days.filter(
        (d): d is number =>
          typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6
      )
    : base.days;
  return {
    id: typeof obj.id === "string" && obj.id ? obj.id : base.id,
    name: typeof obj.name === "string" ? obj.name : base.name,
    days,
    allDay: typeof obj.allDay === "boolean" ? obj.allDay : base.allDay,
    start: typeof obj.start === "string" && obj.start ? obj.start : base.start,
    end: typeof obj.end === "string" && obj.end ? obj.end : base.end,
    action: obj.action === "daily" ? "daily" : obj.action === "note" ? "note" : base.action,
    note: typeof obj.note === "string" ? obj.note : base.note,
  };
}
