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
(Insights ⌘5, Habits ⌘6 and Training ⌘7 as tabs on one page), with Get help and Settings at the foot. Everything
else is a step, not a place: Plan, Focus, Shutdown and the weekly review open from the step tiles on Today and
from the Go menu; Day Off, Say-No Scripts, Rules and Ask Claude live in the Go menu and ⌘K. A nav entry's
`section` decides where it shows (`main`, `projects`, `secondary` or `more`), and `group` folds pages into tabs.

**Today, top to bottom.** Banners only when something needs a decision; the sky; the daily loop as step tiles
(Check In → Plan → Focus → Shut Down, plus the weekly review when it's due), with the first open step ringed;
then two columns: what to do (must-dos, homework, habits) and when (the schedule, notes for today, training).

**Fewer words on screen.** Status lines are a few words. The why and its source sit behind an ⓘ (`InfoTip`;
`<Section why=…>` and `<Banner why=…>` render one). A row shows its one likely action; the rest go in a ⋯ menu
(`Menu`). Lists people rarely open start collapsed (`Disclosure`: paused projects, the habit library, features
that are always on). Empty states say what to do next in one sentence.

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

**Motion.** Brief and functional (sheets rise 180 ms, toggles 180 ms); everything respects reduced motion.

**Avoided defaults.** No warm-cream + serif + terracotta, no black + acid accent, no broadsheet hairlines,
no gradient cards outside the sky, no all-caps eyebrows. The Apple HIG references used are vendored in
`.claude/skills/apple-design/`.
