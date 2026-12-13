/**
 * Days off school. A date is a school day when its weekday is one of the school days and nothing marks it
 * off: an all-day event on one of your school calendars whose title says so ("No School", "Winter Recess",
 * "Schools Closed"), or a range you entered in Settings. Off school means no school block in capacity and
 * no school-night stop the evening before. Pure functions; the day service feeds them events and settings.
 */
import { addDays, type ISODate } from '../../src/core/time';

export interface DayOffRange { start: ISODate; end: ISODate; label: string }
export interface DayOff { date: ISODate; label: string; source: 'calendar' | 'settings'; calendar?: string }

export const DAY_OFF_WORDS = 'no school, no classes, school closed, schools closed, closed, recess, break, vacation, do not attend, day off';
export const DAY_OFF_EXCEPT = 'last day, first day, early dismissal, half day, resume, resumes, reopen, reopens';

/** "a, b; c" → ['a', 'b', 'c'], lowercased. */
export const phrases = (list: string): string[] => list.split(/[,;\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-word, case-insensitive: "break" matches "Winter Break", not "Breakfast with the principal". */
export function mentions(title: string, list: string[]): boolean {
  return list.some((p) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(p).replace(/\s+/g, '\\s+')}($|[^\\p{L}\\p{N}])`, 'iu').test(title));
}

/** Does an all-day event with this title mean no school? "Last day before winter recess" doesn't. */
export const meansNoSchool = (title: string, words: string[], except: string[]) => mentions(title, words) && !mentions(title, except);

/** Dates from start up to, not including, end (an all-day event's end date is exclusive). At most a year. */
export function datesUntil(start: ISODate, endExclusive: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = start; d < endExclusive && out.length < 366; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Dates from first to last day inclusive, as entered in Settings. At most a year. */
export const datesThrough = (first: ISODate, last: ISODate) => datesUntil(first, addDays(last, 1));

/**
 * Days off school within [from, to], one per date. Your own ranges win over calendar events for the
 * label; events count only if they're all-day and their title means no school.
 */
export function daysOff(args: {
  from: ISODate;
  to: ISODate;
  ranges: DayOffRange[];
  events: { title: string; start: string; end: string; allDay: boolean; calendarName?: string }[];
  words: string;
  except: string;
}): DayOff[] {
  const out = new Map<ISODate, DayOff>();
  const add = (d: ISODate, off: Omit<DayOff, 'date'>) => { if (d >= args.from && d <= args.to && !out.has(d)) out.set(d, { date: d, ...off }); };
  for (const r of args.ranges) {
    if (!r.start || !r.end || r.end < r.start) continue;
    for (const d of datesThrough(r.start, r.end)) add(d, { label: r.label.trim() || 'Day off school', source: 'settings' });
  }
  const words = phrases(args.words), except = phrases(args.except);
  for (const e of args.events) {
    if (!e.allDay || !meansNoSchool(e.title, words, except)) continue;
    for (const d of datesUntil(e.start.slice(0, 10), e.end.slice(0, 10))) add(d, { label: e.title, source: 'calendar', calendar: e.calendarName });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}
