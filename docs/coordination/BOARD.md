# Coordination board

Two Claude sessions are working on Margin in parallel. The **cloud** session keeps this file current; the
**desktop** session reads it and doesn't edit it.

**Update, Dec 13:** the user stopped the desktop session, which handed the rest of the redesign (D1) to cloud.
D2–D6 need the Mac and wait for the user. Cloud now runs D1 as parallel agents, each in its own worktree with its
own set of files, and merges their branches here. The ownership table below no longer applies.

**Update, Dec 13, later:** all six D1 agents are merged (table below), with the full checks green at 84103b7:
typecheck, 309 unit tests, build, e2e 5/5. Two follow-up agents are on keyboard focus (sheets, ⌘K, project
cards, Plan rows, icon names) and the toolbar at 760 px (a leading Back link, the calendar's header and
Saturday column). A fresh-context usability test (D1.8) runs against a frozen copy of 84103b7.

**Update, Dec 18:** the two follow-up agents are merged and the usability test is done; fixes for four of its
five top findings are in db9d60b. Full checks green on the branch: typecheck, 309 unit tests, build, e2e 5/5.
D1 is finished. What's left is below under "Open from the usability test" and "Waiting on the user".

- **cloud**: session `margin-6c` in a claude.ai container. It integrates on branch
  `claude/brave-allen-7bia75`, merging every desktop branch, then running typecheck, unit tests, the web build
  and the e2e click-through (Chromium) and fixing what breaks. It can't reach the Mac.
- **desktop**: Claude Code on the Mac, in the clone the installed app runs from. It owns anything that needs
  macOS, the installed app or real accounts, and the UI redesign while that's in flight.

Read the latest board from the Mac: `git fetch origin && git show origin/claude/brave-allen-7bia75:docs/coordination/BOARD.md`

## How it works

1. Desktop pushes its branch after every commit (now: `claude/ui-redesign-apple-guidelines-1e17c4`). Small,
   frequent pushes merge cleanly.
2. Cloud merges each push into `claude/brave-allen-7bia75`. It merges and never rebases, so hashes survive and
   the installed app can still fast-forward. It runs everything, fixes breakages in separate commits, and
   updates this board.
3. Before starting a new task, desktop picks up cloud's fixes:
   `git fetch origin && git merge origin/claude/brave-allen-7bia75`.
4. Neither session pushes `main`. When the integration branch is green, cloud asks the user, and `main`
   fast-forwards to it. The installed app then offers Update and Restart as usual.
5. Desktop reports status and findings in `docs/coordination/DESKTOP.md` on its own branch, one line per task:
   id, done or blocked (and why), branch, and what it checked. Cloud reads that file after each merge.
6. The repo is public. Keep tokens, account data, real task and event names, and anything from notes, check-ins
   or the journal out of commits and this board.

## Who edits what (while the redesign was split; obsolete since Dec 13)

| Area | Owner |
|---|---|
| `web/src/ui/**`, `web/src/styles/**`, `web/src/app/**`, visual changes in `modules/*/web/**`, `docs/DESIGN.md` | desktop |
| `shell/**`, `scripts/install.mjs`, `scripts/update.mjs`, `scripts/package-shell.mjs`, `scripts/app-path.mjs`, `scripts/make-icons.mjs` | desktop |
| Server logic: `modules/*/*.ts` outside `web/`, services and routes in `manifest.ts` (nav entries and descriptions stay with desktop), `src/**` | cloud |
| `tests/**` and new e2e specs; in `tests/e2e/flow.spec.ts`, desktop updates the flow when the UI changes and cloud fixes flakes | cloud |
| `docs/DECISIONS.md` (append-only), `CLAUDE.md` | both; keep edits small |

If a task needs a file the other side owns, make the smallest change you can and say so in the commit message.

## Integrated so far

| Source | Commits | Result on `claude/brave-allen-7bia75` |
|---|---|---|
| desktop `claude/ui-redesign-apple-guidelines-1e17c4` | 590720c UI redesign: calm Today, five-place sidebar, reasons behind ⓘ · 2e68027 Shutdown: confirming the phone step moves on by itself | Merged. Typecheck clean, 283 tests pass, build OK, e2e passes. |
| cloud | 374bfaf e2e: onboarding Continue waits for the step to change · f16263b Notes: a picked [[link]] puts the caret after it in the same render | Fixed two e2e failures, one a real bug: typing right after picking a [[link]] landed the text out of order. |
| cloud | fe551a0 Days off school from your school calendar or dates you enter (C2) | 290 tests, e2e passes. Touches `modules/day/web/index.tsx` by one line (`settingsHide`). |
| desktop `claude/ui-redesign-apple-guidelines-1e17c4` | 8855566 Find anything: sidebar search and More, a ranked palette, plain settings | Merged in f67cc20. Conflicts in the Day module, resolved by keeping both sides: your setting titles and `settingsPanelAfter`, plus the days-off settings (now titled the same way) in `settingsHide`. **Merge the integration branch before you next touch `modules/day/`.** |
| cloud | 71b3e3b e2e: Start button, not the ⓘ beside the section title | The redesign names a section's ⓘ "About Start a block", which `/Start/` matched first. |
| cloud | a40f2ba scripted Claude for the dev daemon; care banner with Claude on · 2204b65 e2e for timeline, Insights, Ask (C3) | 297 tests; e2e 4 specs pass, and the 3 new ones pass repeated 3 times. |
| desktop `claude/ui-redesign-apple-guidelines-1e17c4` | a95bc0d Contrast: text at --ink-2, ⓘ at 3.9:1, --red-fill for the 988 buttons | Merged in 5dc4cca with no conflicts. Typecheck clean, 297 tests, build OK, e2e 4 pass. |
| cloud | 9f14fb4 Plan: checkbox, title and estimate per row; capacity math and a fix when over (D1.1) | 303 tests, e2e 4 pass (the first-run flow now uses the row ⋯ menu and the capacity card's fix button). |
| cloud | d0b3f2a DESIGN.md: navigation, settings, decision lists · f9db783 Today's Homework meta | Docs and copy only. |
| cloud agent: changes | b44da10 merge: Change Sets page (D1.4) and Get Help (D1.5) | Review is a detour with Back; one primary (Apply All / Apply N Selected); dates read "Tue, Oct 27"; Get Help's workload links show only when they'd work. |
| cloud agent: fixes1 | f158001 merge: habits, training, phases, delegation, Day Off, capture (D1.6) | Phase names carry their gloss; Add buttons never pale; one primary in Evening. 304 tests. |
| cloud | dfa3f19 Todoist change titles use human dates; Training's Save | Follow-ups from the agents' reports. |
| cloud agent: a11y | 696d879 merge: keyboard rows, ⋯ menus and ⓘ; sidebar hides at 900 px | Focus ring is an outline; `ItemAction` for rows with controls; WAI-ARIA menu button. |
| cloud agent: insights | 9272ac3 merge: Insights waits for 3 check-ins; chart marks by keyboard; one stop label | ⓘ on Insights down from 7 to 2, citations kept. |
| cloud agent: fixes2 | b0f234d merge: project status chip, glosses, Notes, Rules | Rules' ⓘ down from 10 to 1 (it lists every source); Notes has one primary. Its hover fix ended the `[[Maya]]` e2e flake. |
| cloud | 3e7b987 follow-ups · 84103b7 rituals icon and copy | Check-in sheet shared with Insights; "From your notes" and "From last night" as meta; block titles carry their date. |
| cloud agent: shutdown | 660367d merge: whole-row must-dos, one question per task, logged before "complete" | 309 tests; e2e 5/5 on the merged branch. |
| cloud | b3cc9cb explanations without a source are visible text · debdbf6 docs | The ⓘ is only for rules with a source. |
| cloud agent: narrow | merge of 1b1355c: Back at the toolbar's leading edge, one-line toolbar, 7-day week | The toolbar goes compact by measuring; Saturday always fits at 760 px. |
| cloud agent: focus | merge of c9b5502: sheets trap Tab, palette returns focus, one-link project cards, Plan focus | Unknown icon names warn in development. |
| cloud | 5b9c058 Get Help's Back · 340db1c docs · db9d60b usability fixes | Stop named in Settings; evening explains closed views; ⌘K says Project or Note; Get Help's levers; Music icon migration. |

## Tasks

### desktop
- **D1** Finish the UI redesign. *Moved to cloud on Dec 13.* D1.1–D1.6 are merged (see the table). D1.7:
  DESIGN.md has the new patterns (glosses, ⓘ only for sourced rules, one primary, detours, keyboard and focus)
  and DECISIONS.md has a "Redesign pass" section. D1.8, the usability test, ran Dec 17–18. *D1 is done.*
- **D2** Capture shortcut in Settings: a `captureShortcut` setting in `modules/app` (default `Control+Option+Space`);
  the shell re-registers it on `settings.changed` and falls back to `MARGIN_CAPTURE_SHORTCUT`; if macOS
  refuses the shortcut, the setting says so in one line.
- **D3** Real accounts: with Todoist and Google connected, run a full sync, plus one write inside a throwaway
  test project and calendar (SPEC §10). Record pass or fail with no personal data. Re-record
  `tests/fixtures` only if the response shapes differ, and replace every name, ID and email first.
- **D4** With the window closed: the stop −30/−10/0 and lights-out banners come from Margin.app, and
  Update and Restart works end to end.
- **D5** Claude plan login: reinstall Claude Code so `~/.local/bin/claude` resolves, pick the plan provider in
  Settings → Claude, and run Plan My Day once.

### cloud
- **C1** CI for every desktop push: merge, typecheck, tests, build, e2e, fix, update this board. *(ongoing)*
- **C2** ~~School holidays~~ *done in fe551a0.* Settings → Day anchors → Days off school: pick the calendars that
  list closures, or enter ranges. **For desktop (D6):** on the Mac, pick the real school calendar there and
  check that the "Next 90 days" list shows winter recess (Dec 24) and nothing that isn't a day off; if a title
  is missed or wrongly matched, note it in DESKTOP.md (title only).
- **C3** ~~e2e for timeline, Insights, Ask~~ *done in 2204b65.* `npm run e2e` now starts two daemons: :7319 for
  `flow.spec.ts` (first run) and :7320 for the other specs, which set themselves up through the API
  (`tests/e2e/setup.ts`). Ask runs against a scripted Claude that only the dev daemon has
  (`POST /api/ai/dev/scripted`). **For desktop:** run `npm run e2e` once on the Mac with installed Chrome and
  note the result in DESKTOP.md.
- **C4** *(done with D1: keyboard rows, menus, sheets, palette, charts, narrow layout)* Design and accessibility pass on the redesign in Chromium: every screen in
  light and dark, narrow and wide, Evening mode, keyboard only. Icon-only buttons must have names, and ⓘ and ⋯
  must work from the keyboard.
- **C5** A Save as Template button on a project's Overview. The API already exists:
  `POST /api/projects/:id/save-template`.

## Open from the usability test (D1.8, Dec 18)

A fresh-context tester did 11 tasks on a frozen copy of 84103b7 (all succeeded; two only with effort).
Fixed in db9d60b: the stop named in Settings, evening explains closed views, ⌘K labels, Get Help's levers.
Focus after Make Optional was fixed by the focus agent.
Still open:
- **Free time counts the whole day, also later that day.** At 3:30 PM the Plan said "2h 48m free before your
  9:00 PM stop" and "Fits", while only about 1h 5m was left on the calendar. `day.capacity(date)` uses wake to
  stop (SPEC 4.1). Proposal: for today, count from now; keep the whole-day "full day" check for the banner.
  It changes what "fits" means, so it waits for the user.
- **Must-do pickers treat homework and carried tasks differently.** Plan's "Add a must-do from Todoist…" and the
  shutdown's "Choose tomorrow's must-dos" left out a homework task and a task just carried to tomorrow.
- **Smaller:** no skip link past the sidebar (17 stops); "Make Optional" has no undo and an optional row's menu
  offers no way to make it count again; pausing a project in the evening counts as a broken stop; the sidebar says "Progress" where
  the tab and ⌘K say "Insights"; fixed blocks rows clip at 800 px; Advanced shows a raw-JSON field for date wake
  times.

## Waiting on the user

- Is there more unpushed local work, such as other sessions, worktrees or stashes? The card "Desktop: push local
  Margin work, then work in parallel" pushes all of it under `local/*`, along with an inventory.
- Can `main` move to the integration branch once it's green?
- CLAUDE.md is out of date about navigation: `more` entries now also show in the sidebar's More section, and
  nav `keywords` and the settings `.meta({ title, advanced })` convention aren't described. docs/DESIGN.md and
  the type comment are updated; CLAUDE.md waits for the user's OK, since it instructs every session.
