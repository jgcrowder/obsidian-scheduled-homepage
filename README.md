# Scheduled Homepage

An Obsidian plugin that opens a note — or today's daily note — when Obsidian starts, based on your weekday and time-of-day rules.

## Behavior

- Rules are evaluated **once**, after Obsidian finishes loading the vault/workspace.
- The **first matching rule** (top to bottom) is applied.
- If **no rule matches**, the plugin does nothing, so Obsidian starts normally (restoring the previous session).
- Rule actions:
  - **Open note** — opens the selected note in the active main tab (or focuses it if already open in a tab).
  - **Open today's daily note** — creates today's daily note from your template if it doesn't exist, then opens it.
    - Requires daily notes to be enabled in Obsidian: the **Daily notes** core plugin, or the **Periodic Notes** community plugin.
    - If **Periodic Notes** is enabled, its daily note settings are used.
    - Otherwise the core **Daily notes** settings (`.obsidian/daily-notes.json`) are used, including `{{date}}` / `{{time}}` / `{{title}}` template placeholders.
    - If neither is enabled, the action is skipped with a notice; the plugin never creates daily notes while daily notes is disabled.

## Settings

Open **Settings → Scheduled Homepage**.

- **Rules** — add, reorder (↑/↓), delete. Each rule has:
  - Name
  - Days of week (S M T W T F S)
  - All-day toggle, or a start/end time window. Start is inclusive, end is exclusive; overnight windows (e.g. 22:00 → 06:00) are supported.
  - Action: *Open note* (with path autocomplete) or *Open today's daily note*.
- **Status card** — shows the current date/time, the rule that matches right now (if any), and your Daily Notes settings.
- **Rules note** — optional export/import of rules as YAML frontmatter in a Markdown note (default `Scheduled Homepage Rules.md`).

Example exported frontmatter:

```yaml
rules:
  - name: Sunday
    days: [sun]
    all_day: true
    start: "00:00"
    end: "23:59"
    action: open-note
    note: Notes/Sunday.md
  - name: Workday morning daily note
    days: [mon, tue, wed, thu, fri]
    all_day: false
    start: "08:00"
    end: "10:00"
    action: daily-note
    note: ""
```

## Commands

- **Scheduled Homepage: Open scheduled note now (run rules)** — runs the rules immediately (useful for testing without restarting Obsidian).

## Build

```bash
npm install
npm run build
```

Outputs `main.js`, which together with `manifest.json` and `styles.css` goes into
`<vault>/.obsidian/plugins/scheduled-homepage/`.

## Install manually

1. Create `<vault>/.obsidian/plugins/scheduled-homepage/`.
2. Copy `main.js`, `manifest.json`, and `styles.css` into it.
3. In Obsidian: **Settings → Community plugins → Installed plugins** → enable **Scheduled Homepage**.
