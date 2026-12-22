import { moment } from "obsidian";

/** Minimal subset of the Moment.js API used by the plugin. */
export interface MomentLike {
  format(pattern?: string): string;
}

/**
 * Typed wrapper around Obsidian's `moment()`.
 *
 * Keeping the cast in one place keeps every call site strictly typed.
 */
export function toMoment(date?: Date): MomentLike {
  const factory = moment as unknown as (input?: Date) => MomentLike;
  return factory(date);
}
