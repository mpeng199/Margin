# Margin — notes for Claude Code sessions

Margin is a local, burnout-proof planner for macOS (see `docs/SPEC.md`, the source of truth, and
`docs/DECISIONS.md` for every judgment call). One person uses it every day to run their evenings, so
correctness, calm copy, and speed beat feature count.

## Repository and shipping

This folder is the clone of **github.com/mpeng199/Margin** and also the installed app (the launchd daemon
runs from here; Margin.app is in /Applications). To ship a change: commit and `git push origin main`.
Installed copies notice within an hour (`modules/update`) and offer **Update and Restart**, which runs
`scripts/update.mjs`: fast-forward pull → `npm install` if dependencies changed → build → `scripts/install.mjs
--relaunch`. Don't leave uncommitted edits to tracked files here: they block updates on purpose.
`.claude/skills/apple-design` is a git submodule (`git submodule update --init`).

## Run, test, build

```bash
./start.sh                      # install (first run) + start: builds web, installs launchd agent, opens Margin.app
npm run dev                     # daemon (tsx watch, data in .margin-dev/) + Vite on :5173 proxying /api
npm test                        # vitest: tests/** and modules/**/*.test.ts
npx tsc --noEmit -p tsconfig.json
npm run build                   # web → web/dist (the daemon serves it)
npm run e2e                     # Playwright in Chrome; starts its own dev daemons (:7319 first run, :7320 features)
npm run new-module -- <id> "<description>"   # scaffold a module (or use the /new-module skill)
```

Ports: the installed daemon is `127.0.0.1:7317`; `.claude/launch.json` runs a dev daemon on `7318`
with `MARGIN_DATA_DIR=.margin-dev`, in-memory Keychain, and log-only notifications.
On any dev daemon, `POST /api/ai/dev/scripted {"on":true}` swaps in a scripted Claude (no account, same answer
every time) for demos and the Ask e2e; the route doesn't exist without `MARGIN_DEV=1`.

## Architecture

```
src/core/          shell: boot, db (node:sqlite), registry, bus, scheduler, settings, keychain,
                   notify, changesets, rules, http (Hono), time (Luxon, DST-safe)
src/integrations/  todoist/ (client + mock), google/ (client, oauth, mock), claude/
src/daemon.ts      background process (launchd agent dev.minimike.margin)
src/mcp/           MCP server exposing Margin to Claude Code / Claude desktop
modules/<id>/      every feature: manifest.ts (+ server files), web/index.tsx, <id>.test.ts
web/src/           React shell: app/ (Shell, Page, Palette, ChangeSets, Settings), ui/ (kit), lib/
shell/             Electron main process (window, menus, tray, global capture, notifications)
scripts/           install.mjs (launchd + packaging), package-shell.mjs, make-icons.mjs, new-module.mjs
```

Processes: the **daemon** owns all data, sync, rules and scheduling and serves the web app.
**Margin.app** (Electron) is a thin window: vibrancy, menu bar, tray, global ⌃⌥Space capture, and
Notification Center delivery (the daemon pushes notifications over SSE; with no shell connected it
falls back to `osascript`). Shell preferences are the `app` module's settings (`menuBarIcon`); the shell
re-reads them on every `settings.changed` and reconnect.

## Module contract (read `src/core/types.ts`)

A module is a folder with `manifest.ts` default-exporting `defineModule({...})`. Discovery is
automatic (folders starting with `_` are skipped). The manifest declares: `settings` (zod, every field
defaulted → Settings UI is generated), `migrations` (append-only SQL), `service(ctx)` (API other
modules call via `ctx.service(id)` / `ctx.maybe(id)`), `routes` (mounted at `/api/<id>`), `jobs`
(`every` minutes or `at` wall-clock times), `notifications(ctx, date)` (planned per day, sent once per
key), `emits`/`on` (events), `rules` (conditions/actions/defaults), `claude` (tools + context),
`nav` and `widgets` (rendered by the web half). A nav entry's `section` places it: `main` (sidebar),
`secondary` (sidebar foot), `more` (Go menu, ⌘K and Today tiles only); `group: 'progress'` folds it into the
Progress tabs. Keep the sidebar at five places; a new feature is usually a `more` entry or a Today tile.

The web half `modules/<id>/web/index.tsx` default-exports `defineWebModule({ id, routes, widgets,
commands, settingsPanel, settingsHide })` from `@web/lib/module`. Widget slots: `today.head` (beside the
date), `today.hero` (the sky), `today.loop` (one `<Step>` tile each), `today.banner` (only when something needs
a decision), `today.main`, `today.side`, `evening`, `offday`. Routes with `work: true` and nav entries with
`work: true` are gated in Evening mode and on the off-day.

### Cross-module services (call through `ctx.maybe` when the module is optional)

| id | service highlights |
|---|---|
| `day` | `planningDate()`, `anchors(date)`, `state()`, `mode()`, `workAllowed()`, `capacity(date)`, `week()`, `timeline(date)`, `breakStop()`, `isOffDay()` |
| `todoist` | `sync()`, `tasks(filter)`, `task(id)`, `meta/setMeta(taskId)`, `close`, `reschedule` (keeps recurrence), `update`, `move`, `addLabel`, `comment`, `add`, `quickAdd`, `drop` (never deletes), `setEstimate`, `completions(from,to)`, `projects()`, `sections()`, `labels()`, `status()` |
| `google` | `sync()`, `eventsBetween(start,end,{calendarIds})`, `calendars()`, `ensureAppCalendar(kind, ref, summary, color)`, `appCalendarId`, `createEvent/patchEvent/deleteEvent` (app-owned only), `status()` |
| `plan` | `loadFor(date)` (feeds capacity), `mustDos(date)`, `homework(date)`, `carry(taskIds, toDate)`, `triageQueue()` |
| `shutdown` | `completedAt(date)` (Evening mode starts here or at the stop) |
| `rituals` | `get(id)` editable checklists: `shutdown`, `weekly-review`, `morning` |
| `projects` | `list()`, `get(id)`, `filterForMain(events)` (separation rule), `projectForTask(task)`, `isHidden(task)` (paused/dropped), `activeNonSchool()` |
| `checkin` | `entry(date)`, `entries(from,to)`, `sleepNights(n)` |
| `focus` | `timeLogs({projectId, from, to})`, `active()` |
| `gethelp` | `open(reason)` |
| `ai` | `enabled()`, `run(feature, input)`, `usage()` |
| `update` | `status()`, `check()` (git fetch + compare with installed.json), `apply()` (detached updater), `dismiss()` |
| `brain` | `list(filter)`, `get(id)`, `byTitle(title)`, `create/update/append/remove/restore`, `capture(text)`, `daily(date)`, `search(q)`, `forToday(date)`, `claude.search/read/list` (privacy-filtered), `importFolder(dir)` |

### Events (persisted in `events`, forwarded to the UI over SSE)

`day.started`, `mode.changed`, `stop.broken`, `day.late_night_declared`, `task.completed`,
`task.carried {taskId, count}`, `task.triaged`, `task.dropped`, `plan.accepted`, `shutdown.started`,
`shutdown.completed {date, at}`, `checkin.submitted {date, sleepMin, energy}`, `review.completed`,
`focus.completed {projectId, minutes}`, `habit.logged`, `project.status_changed`, `rule.fired`,
`gethelp.opened`, `todoist.synced`, `google.synced`, `changeset.proposed`, `changeset.applied`,
`brain.note_created`, `brain.note_changed`, `brain.note_renamed`, `brain.note_deleted`, `brain.note_restored`,
`brain.compiled`, `brain.imported` (body autosaves emit nothing).

### Second brain (`modules/brain`, called Notes in the app)

Notes have two texts: `body` (the person's) and `auto` + `auto_wellbeing` (compiled from other modules by
`compile.ts`, read-only, never touches `body`). To surface a new module's data in the brain, add a generator to
`compile.ts` that reads your service and returns `{ prefix, notes }`; put sleep/mood/ratings in `wellbeing`.
[[links]] and #tags are parsed by `parse.ts` on both sides. Claude only reads through `svc.claude.*`.

## Conventions

- **Never delete** Todoist tasks/projects or Google events Margin didn't create. Bulk writes and
  anything Claude initiates go through `ctx.changes.propose(...)`; single direct actions (checking off
  a task) apply immediately.
- **Time**: use `src/core/time.ts`. Dates are `'YYYY-MM-DD'` strings; moments are Luxon DateTimes in
  the user's zone; durations are elapsed minutes. Never `new Date(y, m, d)` math, never `86400000`.
  Tests pin the clock with `testApp({ at: '…' })` and must cover the Nov 1, 2026 DST change where
  time matters.
- **Copy**: direct and specific, no cheerleading, no guilt; misses are data. Every core rule shows
  a one-line why with its source (`<Section why=…>` or `<Why source=…>`), shown behind an ⓘ, never as
a paragraph. Buttons in Title Case,
  body in sentence case. Errors say what happened and what to do.
- **UI**: build from `@web/ui` (Section/Group/Item lists, Button, Sheet, Banner, Tag, Toggle, InfoTip,
  Menu for ⋯ row actions, Disclosure for lists people rarely open, Step, …) and tokens in
  `web/src/styles/tokens.css`. One primary action per screen; a row shows its likeliest action and puts the
  rest in a `Menu`. See `docs/DESIGN.md`. Module-specific CSS goes in `modules/<id>/web/<id>.css`
  imported by the module's web file, using the tokens. Accent = system accent; amber = needs a
  decision; red = Get help only; dusk = evening.
- **Data fetching**: `useApi(path)` / `useAction(method, path)`; every bus event refetches.
- **Secrets** only through `ctx.keychain`. Never log tokens.
- Tests: `tests/helpers.ts` → `testApp({ at, only })` boots a temp app with mocks.
- Design references: `.claude/skills/apple-design/` (HIG pages) and `docs/DESIGN.md`.
