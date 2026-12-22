import { Notice, Plugin } from "obsidian";
import {
  DEFAULT_SETTINGS,
  Rule,
  ScheduledHomepageSettings,
  normalizeStoredRule,
} from "./types";
import { findMatchingRule } from "./matching";
import { openTodaysDailyNote } from "./dailyNotes";
import { openNoteInMainLeaf, resolveNote } from "./openNote";
import { ScheduledHomepageSettingTab } from "./settingsTab";
import { errorMessage } from "./utils";

export default class ScheduledHomepagePlugin extends Plugin {
  settings: ScheduledHomepageSettings = {
    rules: [],
    rulesNotePath: DEFAULT_SETTINGS.rulesNotePath,
  };

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addSettingTab(new ScheduledHomepageSettingTab(this.app, this));

    this.addCommand({
      id: "open-scheduled-note-now",
      name: "Open scheduled note now (run rules)",
      callback: () => {
        void this.runRules(true);
      },
    });

    // Evaluate once, after Obsidian has restored the workspace.
    // When no rule matches we do nothing, preserving Obsidian's default startup.
    this.app.workspace.onLayoutReady(() => {
      void this.runRules(false);
    });
  }

  async loadSettings(): Promise<void> {
    const data = (await this.loadData()) as Partial<ScheduledHomepageSettings> | null;
    const storedRules = data?.rules;
    const rulesNotePath = data?.rulesNotePath;
    this.settings = {
      rules: Array.isArray(storedRules) ? storedRules.map(normalizeStoredRule) : [],
      rulesNotePath:
        typeof rulesNotePath === "string" && rulesNotePath.trim()
          ? rulesNotePath
          : DEFAULT_SETTINGS.rulesNotePath,
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async runRules(manual: boolean): Promise<void> {
    const now = new Date();
    const rule = findMatchingRule(this.settings.rules, now);

    if (!rule) {
      if (manual) new Notice("Scheduled Homepage: no rule matches right now.");
      return;
    }

    try {
      await this.executeRule(rule);
      if (manual) {
        new Notice(`Scheduled Homepage: ran "${rule.name || "(unnamed rule)"}"`);
      }
    } catch (error) {
      console.error("Scheduled Homepage:", error);
      new Notice(`Scheduled Homepage: ${errorMessage(error)}`);
    }
  }

  private async executeRule(rule: Rule): Promise<void> {
    if (rule.action === "daily") {
      await openTodaysDailyNote(this.app);
      return;
    }

    const file = resolveNote(this.app, rule.note);
    if (!file) {
      throw new Error(`Note not found: ${rule.note || "(no note set)"}`);
    }
    await openNoteInMainLeaf(this.app, file);
  }
}
