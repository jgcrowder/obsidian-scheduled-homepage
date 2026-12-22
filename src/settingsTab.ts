import {
  AbstractInputSuggest,
  App,
  Notice,
  PluginSettingTab,
  Setting,
  TFile,
} from "obsidian";
import { toMoment } from "./date";
import type ScheduledHomepagePlugin from "./main";
import {
  DAY_LETTERS,
  DAY_NAMES,
  DEFAULT_SETTINGS,
  Rule,
  RuleAction,
  createRule,
} from "./types";
import { describeRuleAction, findMatchingRule, parseTime } from "./matching";
import {
  getDailyNotesConfig,
  isCoreDailyNotesEnabled,
  isPeriodicNotesEnabled,
} from "./dailyNotes";
import { exportRulesToNote, importRulesFromNote } from "./rulesNote";
import { resolveNote } from "./openNote";
import { errorMessage } from "./utils";

export class ScheduledHomepageSettingTab extends PluginSettingTab {
  plugin: ScheduledHomepagePlugin;
  private statusEl: HTMLElement | null = null;
  private dailyInfoEl: HTMLElement | null = null;
  private saveTimer: number | null = null;

  constructor(app: App, plugin: ScheduledHomepagePlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    this.statusEl = null;
    this.dailyInfoEl = null;

    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "On startup, the first matching rule below is applied. If no rule matches, nothing is changed and Obsidian starts normally. Rules are evaluated once when Obsidian finishes loading.",
    });

    const statusCard = containerEl.createDiv({ cls: "sh-status-card" });
    this.statusEl = statusCard.createDiv({ cls: "sh-status" });
    this.dailyInfoEl = statusCard.createDiv({ cls: "sh-status-sub" });
    this.renderStatus();
    void this.refreshDailyInfo();

    new Setting(containerEl)
      .setName("Rules")
      .setHeading()
      .addButton((button) =>
        button
          .setButtonText("+ Add rule")
          .setCta()
          .onClick(() => {
            this.plugin.settings.rules.push(createRule());
            void this.persistAndRedisplay();
          })
      );

    if (this.plugin.settings.rules.length === 0) {
      containerEl.createDiv({
        cls: "sh-empty",
        text: "No rules yet. Add a rule to get started.",
      });
    }

    const rulesWrap = containerEl.createDiv({ cls: "sh-rules" });
    this.plugin.settings.rules.forEach((rule, index) => {
      this.renderRule(rulesWrap, rule, index);
    });

    new Setting(containerEl)
      .setName("Rules note (backup / import / export)")
      .setHeading();
    new Setting(containerEl)
      .setName("Rules note path")
      .setDesc("Markdown note used for exporting and importing rules as YAML frontmatter.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SETTINGS.rulesNotePath)
          .setValue(this.plugin.settings.rulesNotePath)
          .onChange((value) => {
            this.plugin.settings.rulesNotePath =
              value.trim() || DEFAULT_SETTINGS.rulesNotePath;
            this.saveSoon();
          })
      );

    new Setting(containerEl)
      .setName("Export / import")
      .setDesc(
        "Export writes the current rules to the note above. Import replaces the rules with the note's frontmatter rules."
      )
      .addButton((button) =>
        button.setButtonText("Export rules to note").onClick(async () => {
          try {
            await this.flushSave();
            const path = await exportRulesToNote(
              this.app,
              this.plugin.settings.rules,
              this.plugin.settings.rulesNotePath
            );
            new Notice(`Rules exported to ${path}`);
          } catch (error) {
            new Notice(`Export failed: ${errorMessage(error)}`);
          }
        })
      )
      .addButton((button) =>
        button.setButtonText("Import rules from note").onClick(async () => {
          try {
            const rules = await importRulesFromNote(
              this.app,
              this.plugin.settings.rulesNotePath
            );
            this.plugin.settings.rules = rules;
            await this.plugin.saveSettings();
            new Notice(`Imported ${rules.length} rule(s)`);
            this.display();
          } catch (error) {
            new Notice(`Import failed: ${errorMessage(error)}`);
          }
        })
      );
  }

  private renderStatus(): void {
    if (!this.statusEl) return;
    const now = new Date();
    const matched = findMatchingRule(this.plugin.settings.rules, now);
    const timeText = toMoment(now).format("dddd, MMM D YYYY, h:mm A");
    if (!matched) {
      this.statusEl.setText(
        `Now: ${timeText} — no rule matches → Obsidian default startup`
      );
      this.statusEl.removeClass("sh-match");
      return;
    }
    this.statusEl.setText(
      `Now: ${timeText} — matches "${matched.name || "(unnamed rule)"}" → ${describeRuleAction(matched)}`
    );
    this.statusEl.addClass("sh-match");
  }

  private async refreshDailyInfo(): Promise<void> {
    if (!this.dailyInfoEl) return;
    if (isPeriodicNotesEnabled(this.app)) {
      this.dailyInfoEl.setText(
        "Daily Notes settings: managed by the Periodic Notes plugin."
      );
      return;
    }
    const [config, coreEnabled] = await Promise.all([
      getDailyNotesConfig(this.app),
      Promise.resolve(isCoreDailyNotesEnabled(this.app)),
    ]);
    if (!this.dailyInfoEl) return;

    if (!coreEnabled) {
      this.dailyInfoEl.setText(
        "Daily notes is disabled in Obsidian. Daily note rules won't run until you enable the Daily notes core plugin or the Periodic Notes plugin."
      );
      return;
    }

    const folder = (config.folder ?? "").trim() || "(vault root)";
    const format = (config.format ?? "").trim() || "YYYY-MM-DD";
    const template = (config.template ?? "").trim() || "(none)";
    this.dailyInfoEl.setText(
      `Daily Notes settings: folder "${folder}", format "${format}", template "${template}".`
    );
  }

  private renderRule(parent: HTMLElement, rule: Rule, index: number): void {
    const card = parent.createDiv({ cls: "sh-rule" });

    // Header: name + reorder/delete
    const header = card.createDiv({ cls: "sh-rule-header" });
    const nameInput = header.createEl("input", {
      cls: "sh-rule-name",
      attr: { type: "text", placeholder: "Rule name" },
    });
    nameInput.value = rule.name;
    nameInput.addEventListener("input", () => {
      rule.name = nameInput.value;
      this.saveSoon();
    });

    const upBtn = header.createEl("button", { text: "↑", attr: { "aria-label": "Move rule up" } });
    upBtn.type = "button";
    upBtn.disabled = index === 0;
    upBtn.addEventListener("click", () => void this.moveRule(index, -1));

    const downBtn = header.createEl("button", { text: "↓", attr: { "aria-label": "Move rule down" } });
    downBtn.type = "button";
    downBtn.disabled = index === this.plugin.settings.rules.length - 1;
    downBtn.addEventListener("click", () => void this.moveRule(index, 1));

    const delBtn = header.createEl("button", { text: "🗑", attr: { "aria-label": "Delete rule" } });
    delBtn.type = "button";
    delBtn.addEventListener("click", () => {
      this.plugin.settings.rules.splice(index, 1);
      void this.persistAndRedisplay();
    });

    // Days
    const daysRow = card.createDiv({ cls: "sh-row" });
    daysRow.createSpan({ cls: "sh-label", text: "Days" });
    const daysWrap = daysRow.createDiv({ cls: "sh-days" });
    DAY_LETTERS.forEach((letter, day) => {
      const dayBtn = daysWrap.createEl("button", {
        cls: "sh-day-btn",
        text: letter,
        attr: {
          "aria-label": DAY_NAMES[day],
          "aria-pressed": rule.days.includes(day) ? "true" : "false",
        },
      });
      dayBtn.type = "button";
      dayBtn.toggleClass("is-active", rule.days.includes(day));
      dayBtn.addEventListener("click", () => {
        if (rule.days.includes(day)) {
          rule.days = rule.days.filter((d) => d !== day);
        } else {
          rule.days = [...rule.days, day].sort((a, b) => a - b);
        }
        const active = rule.days.includes(day);
        dayBtn.toggleClass("is-active", active);
        dayBtn.setAttr("aria-pressed", active ? "true" : "false");
        this.saveSoon();
      });
    });

    // Time
    const timeRow = card.createDiv({ cls: "sh-row" });
    timeRow.createSpan({ cls: "sh-label", text: "Time" });

    const allDayLabel = timeRow.createEl("label", { cls: "sh-checkbox" });
    const allDayInput = allDayLabel.createEl("input", { attr: { type: "checkbox" } });
    allDayInput.checked = rule.allDay;
    allDayLabel.appendText(" All day");

    const startInput = timeRow.createEl("input", {
      cls: "sh-time",
      attr: { type: "time" },
    });
    startInput.value = rule.start;

    const arrow = timeRow.createSpan({ cls: "sh-time-sep", text: "→" });

    const endInput = timeRow.createEl("input", {
      cls: "sh-time",
      attr: { type: "time" },
    });
    endInput.value = rule.end;

    const syncTimeEnabled = (): void => {
      startInput.disabled = rule.allDay;
      endInput.disabled = rule.allDay;
      arrow.toggleClass("sh-hidden", rule.allDay);
    };
    syncTimeEnabled();

    allDayInput.addEventListener("change", () => {
      rule.allDay = allDayInput.checked;
      syncTimeEnabled();
      this.saveSoon();
    });
    startInput.addEventListener("change", () => {
      if (startInput.value) rule.start = startInput.value;
      else startInput.value = rule.start;
      this.saveSoon();
    });
    endInput.addEventListener("change", () => {
      if (endInput.value) rule.end = endInput.value;
      else endInput.value = rule.end;
      this.saveSoon();
    });

    // Action
    const actionRow = card.createDiv({ cls: "sh-row" });
    actionRow.createSpan({ cls: "sh-label", text: "Action" });
    const actionSelect = actionRow.createEl("select", { cls: "dropdown sh-action-select" });
    actionSelect.createEl("option", { text: "Open note", attr: { value: "note" } });
    actionSelect.createEl("option", {
      text: "Open today's daily note",
      attr: { value: "daily" },
    });
    actionSelect.value = rule.action;

    // Action detail: note picker or daily-note hint
    const detailRow = card.createDiv({ cls: "sh-row" });
    const detailLabel = detailRow.createSpan({ cls: "sh-label", text: "Note" });
    const noteInput = detailRow.createEl("input", {
      cls: "sh-note-input",
      attr: { type: "text", placeholder: "Folder/Note.md" },
    });
    noteInput.value = rule.note;
    new NotePathSuggest(this.app, noteInput);

    const dailyHint = detailRow.createDiv({
      cls: "sh-daily-hint",
      text: "Creates (if missing) and opens today's daily note. Requires the Daily notes core plugin or the Periodic Notes plugin.",
    });

    const syncAction = (): void => {
      const isNote = rule.action === "note";
      detailLabel.toggleClass("sh-hidden", !isNote);
      noteInput.toggleClass("sh-hidden", !isNote);
      dailyHint.toggleClass("sh-hidden", isNote);
    };
    syncAction();

    actionSelect.addEventListener("change", () => {
      rule.action = actionSelect.value as RuleAction;
      syncAction();
      this.saveSoon();
    });

    noteInput.addEventListener("change", () => {
      rule.note = noteInput.value.trim();
      noteInput.value = rule.note;
      this.saveSoon();
    });

    // Validation/warning line
    const warningEl = card.createDiv({ cls: "sh-warning" });
    this.updateRuleWarning(rule, warningEl);
  }

  private updateRuleWarning(rule: Rule, el: HTMLElement): void {
    const warnings: string[] = [];
    if (rule.days.length === 0) warnings.push("Select at least one day.");
    if (!rule.allDay && (parseTime(rule.start) === null || parseTime(rule.end) === null)) {
      warnings.push("Enter valid start and end times.");
    }
    if (rule.action === "note") {
      if (!rule.note.trim()) warnings.push("Choose a note to open.");
      else if (!resolveNote(this.app, rule.note)) warnings.push(`Note not found: ${rule.note}`);
    }
    if (
      rule.action === "daily" &&
      !isCoreDailyNotesEnabled(this.app) &&
      !isPeriodicNotesEnabled(this.app)
    ) {
      warnings.push("Daily notes is disabled in Obsidian.");
    }

    if (warnings.length === 0) {
      el.setText("");
      el.addClass("sh-hidden");
    } else {
      el.setText(warnings.join(" "));
      el.removeClass("sh-hidden");
    }
    this.renderStatus();
  }

  private async moveRule(index: number, delta: number): Promise<void> {
    const rules = this.plugin.settings.rules;
    const target = index + delta;
    if (target < 0 || target >= rules.length) return;
    [rules[index], rules[target]] = [rules[target], rules[index]];
    await this.persistAndRedisplay();
  }

  private async persistAndRedisplay(): Promise<void> {
    await this.plugin.saveSettings();
    this.display();
  }

  private saveSoon(): void {
    this.renderStatus();
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.plugin.saveSettings();
    }, 300);
  }

  private async flushSave(): Promise<void> {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    await this.plugin.saveSettings();
  }
}

class NotePathSuggest extends AbstractInputSuggest<TFile> {
  private readonly inputEl: HTMLInputElement;

  constructor(app: App, inputEl: HTMLInputElement) {
    super(app, inputEl);
    this.inputEl = inputEl;
    this.limit = 30;
  }

  protected getSuggestions(query: string): TFile[] {
    const needle = query.trim().toLowerCase();
    const files = this.app.vault.getMarkdownFiles();
    if (!needle) return files.slice(0, this.limit);
    return files
      .filter((file) => file.path.toLowerCase().includes(needle))
      .slice(0, this.limit);
  }

  renderSuggestion(file: TFile, el: HTMLElement): void {
    el.setText(file.path);
  }

  selectSuggestion(file: TFile, _evt: MouseEvent | KeyboardEvent): void {
    this.setValue(file.path);
    this.inputEl.dispatchEvent(new Event("input"));
    this.inputEl.dispatchEvent(new Event("change"));
    this.close();
  }
}
