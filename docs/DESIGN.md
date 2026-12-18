# Design

**Thesis.** A calm Mac utility whose one job is to protect the stop. Each screen does one thing, shows one
primary action, and keeps its reasons a click away. The model is Opal or ScreenZen (a hero, a few words,
the next step obvious), not a dense tracker.

**Signature: the sky over the day.** Today opens on a sky card whose gradient follows the clock (morning,
afternoon, golden hour in the last two hours before the stop, dusk after it), the count to the stop in large
type, and the horizon under it: daylight from wake to the stop, a crisp line at the stop, dusk until
lights-out. Evening mode reuses the dusk sky for the count to lights-out; the calendar tints each day after its
stop. The app icon is the sun half-set on a horizon. The sky is the only gradient and the only bold move.

**Navigation.** The sidebar holds five places: Today ⌘1, Calendar ⌘2, Projects ⌘3, Notes ⌘4 and Progress
(Insights ⌘5, Habits ⌘6 and Training ⌘7 as tabs on one page), with Search (⌘K) above them and Get Help and
Settings at the foot. Everything else is a step, not a place: Plan, Focus, Shutdown and the weekly review open
from the step tiles on Today. They, Day Off, Ask Claude, Say-No Scripts and Rules are listed under the sidebar's
More section (folded by default, open while you're on one of them), in the Go menu and in ⌘K. A nav entry's
`section` decides where it shows (`main`, `projects`, `secondary` or `more`), `group` folds pages into tabs, and
`keywords` are extra words ⌘K matches ("end the day" finds Shutdown). At 900 px and narrower the sidebar
hides behind a Sidebar button at the toolbar's leading edge and opens over the content; choosing a place
closes it and puts focus on the page's title.

**Settings.** Generated from each module's zod schema. Every field gets a Title Case name with
`.meta({ title: 'Must-Dos per Day' })` and a one-line `.describe()`; fields people rarely change add
`advanced: true` and fold under an Advanced disclosure. A module with its own editor sets `settingsPanel`,
hides the fields it replaces with `settingsHide`, and puts the panel after the generated fields with
`settingsPanelAfter`.

**Today, top to bottom.** Banners only when something needs a decision; the sky; the daily loop as step tiles
(Check In → Plan → Focus → Shut Down, plus the weekly review when it's due), with the first open step ringed;
then two columns: what to do (must-dos, homework, habits) and when (the schedule, notes for today, training).

**Fewer words on screen.** Status lines are a few words. A rule's why and its source sit behind an ⓘ
(`InfoTip`; `<Section why=…>` and `<Banner why=…>` render one). An ⓘ is only for a rule with a source: a plain
explanation is meta text beside the title (`<Section meta=…>`) or a caption under it (`footer`), readable
without a click. A row shows its one likely action; the rest go in a ⋯ menu (`Menu`). Lists people rarely open
start collapsed (`Disclosure`: paused projects, the habit library, features that are always on). Empty states
say what to do next in one sentence.

**Names that need a gloss.** The SPEC's terms stay (Stabilize, Recover, Rebuild; Core, Maintain, Pause, Drop),
and wherever one appears it carries the same plain line: in every picker option, and as meta or a subtitle when
the name stands alone. The lines live in one place each (`statusGloss()`, `PHASE_GLOSS`), so screens agree.

**One primary action.** Each screen has one primary button, and it moves when the moment changes (in Evening,
Start Shutdown until the shutdown is logged, then Save as Task). An Add button is never disabled: with nothing
typed, the click puts the cursor in the field. In a modal sheet the primary waits until the form is complete,
and a visible line says what's missing.

**Detours come back.** Screens opened from somewhere else to finish one thing (Review changes, Get Help in
Evening mode) pass `back={{ to, label }}` to `Page`: "‹ Place" at the toolbar's leading edge, after the Sidebar
button, named "Back to <place>" for VoiceOver. Finishing (Apply, Discard) returns there.

**The toolbar keeps to one line.** `Page` measures it after each render and on resize. When a tool page's title
or subtitle would be cut off, or an action would leave the window, it goes compact: buttons whose label is wrapped
in `ToolbarLabel` show only their icon or count (the label stays their name) and keyboard hints hide. Past that,
the title and subtitle end in an ellipsis, the subtitle first.

**Lists that ask for a decision** (the Plan page is the model). A row is a checkbox, the title and one value
(the estimate); everything else is in its ⋯ menu. Show the arithmetic behind a verdict on the screen ("Estimates
add up to 2h 30m. Padded ×1.5 for overruns, that's 3h 45m."), not only behind ⓘ. When the primary action is
off, a visible line says what turns it on, never a hover-only tooltip, and the screen offers the fix (one
button that makes the suggested tasks optional). Once the action is done, its button becomes a status tag
("Accepted 3:35 PM"). A row that moves to another section says where it went (a toast) and is briefly tinted
there.

**Platform first.** System font (SF Pro): body 14, section titles 17, page titles 28, one display number per
screen. The system accent for controls (the shell reads it from macOS); light and dark follow the system (no
in-app appearance switch, per HIG); vibrancy only on the sidebar and capture panel, never on content; native
menu bar with every command; ⌘K palette; standard shortcuts. Controls are at least 28 px tall.

**Vernacular.** Grouped lists in rounded cards (radius 14) on a tinted canvas, 48 px rows, pill buttons,
hairline separators inset from the leading edge. Radius grows with container size: controls 8, groups 14,
sheets 18.

**Color has one meaning each.** Accent = action and selection. Amber = needs a decision / over capacity.
Green = on track (rare). Red = Get help, red flags and destructive menu items only. Dusk = evening. Text
contrast ≥ 4.5:1 in both appearances; increased-contrast and reduced-transparency are handled in `tokens.css`.

**Copy.** Direct, specific, sentence case; buttons and menu items in Title Case. No cheerleading, no guilt,
no exclamation marks. Misses are data. Every core rule carries a one-line why with its source, behind ⓘ.

**Keyboard and focus.** Everything works from the keyboard, and every control has a name. The focus ring is a
3 px outline in the accent (solid under Increase Contrast); text fields keep their shadow ring. Nothing
interactive nests: an `Item` with `onClick` is itself one button, and a row that holds controls (a checkbox, a
⋯) wraps its title in `ItemAction`, whose hit area stretches under them. ⋯ menus open on Return, Space or ↓, move
with the arrows, Home and End, and Escape returns to the ⋯. Escape closes the innermost thing first: a menu or
tip, then the sheet. A chart is one tab stop whose arrow keys walk its named marks.

**Motion.** Brief and functional (sheets rise 180 ms, toggles 180 ms); everything respects reduced motion.

**Avoided defaults.** No warm-cream + serif + terracotta, no black + acid accent, no broadsheet hairlines,
no gradient cards outside the sky, no all-caps eyebrows. The Apple HIG references used are vendored in
`.claude/skills/apple-design/`.
