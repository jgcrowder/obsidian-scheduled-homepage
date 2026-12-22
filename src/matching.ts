import { Rule } from "./types";

/** Parses "HH:mm" (or "24:00") into minutes since midnight. Returns null when invalid. */
export function parseTime(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "24:00") return 24 * 60;
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function ruleMatches(rule: Rule, now: Date): boolean {
  if (!rule.days.includes(now.getDay())) return false;
  if (rule.allDay) return true;

  const start = parseTime(rule.start);
  const end = parseTime(rule.end);
  if (start === null || end === null) return false;
  if (start === end) return true;

  const current = now.getHours() * 60 + now.getMinutes();

  if (start < end) {
    return current >= start && current < end;
  }

  // Overnight window, e.g. 22:00 -> 06:00.
  return current >= start || current < end;
}

/** Returns the first matching rule (list order is priority), or null. */
export function findMatchingRule(rules: Rule[], now: Date): Rule | null {
  for (const rule of rules) {
    if (ruleMatches(rule, now)) return rule;
  }
  return null;
}

export function describeRuleAction(rule: Rule): string {
  if (rule.action === "daily") return "Open today's daily note";
  const note = rule.note.trim();
  return note ? `Open note: ${note}` : "Open note (no note set)";
}
