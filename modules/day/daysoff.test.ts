import { describe, it, expect } from 'vitest';
import { testApp } from '../../tests/helpers';
import type { GoogleService } from '../google/manifest';
import type { DayService } from './manifest';
import { DAY_OFF_EXCEPT, DAY_OFF_WORDS, datesUntil, daysOff, meansNoSchool, phrases } from './daysoff';

const HUNTER = 'hunter-feed@import.calendar.google.com';
const words = phrases(DAY_OFF_WORDS), except = phrases(DAY_OFF_EXCEPT);
const blocks = [
  { id: 'school-mwth', label: 'School', kind: 'school', days: [1, 3, 4], start: '06:45', end: '14:02' },
  { id: 'school-tf', label: 'School', kind: 'school', days: [2, 5], start: '08:45', end: '15:30' },
  { id: 'lab', label: 'Lab', kind: 'lab', days: [1, 2, 3, 4, 5], start: '15:40', end: '18:15' },
];
const t = (d: any) => d.toFormat('yyyy-MM-dd HH:mm ZZZZ');

describe('days off school: which titles count', () => {
  it('reads closures and recesses as days off', () => {
    for (const title of ['Winter Recess (schools closed)', 'No School - Rosh Hashanah', 'Thanksgiving Recess', 'Spring Break',
      'Chancellor’s Conference Day: students do not attend', 'SCHOOLS CLOSED', 'Midwinter Recess', 'No classes for students']) {
      expect(meansNoSchool(title, words, except), title).toBe(true);
    }
  });

  it('leaves school days alone: early dismissals, last days, whole words only', () => {
    for (const title of ['Early dismissal', 'Last day before winter recess', 'Classes resume', 'Breakfast with the principal',
      'Chemistry unit test', 'Holiday concert', 'Half day: parent-teacher conferences']) {
      expect(meansNoSchool(title, words, except), title).toBe(false);
    }
  });

  it('expands an all-day event across the new year with Google’s exclusive end date', () => {
    expect(datesUntil('2026-12-24', '2027-01-02')).toEqual(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28',
      '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
  });

  it('gives one entry per date, with your own label over the calendar’s', () => {
    const out = daysOff({
      from: '2026-12-23', to: '2026-12-26',
      ranges: [{ start: '2026-12-25', end: '2026-12-25', label: 'Family' }],
      events: [{ title: 'Winter Recess', start: '2026-12-24', end: '2027-01-02', allDay: true, calendarName: 'Hunter' },
        { title: 'Recess duty', start: '2026-12-23T12:00:00-05:00', end: '2026-12-23T12:30:00-05:00', allDay: false }],
      words: DAY_OFF_WORDS, except: DAY_OFF_EXCEPT,
    });
    expect(out.map((o) => [o.date, o.label, o.source])).toEqual([
      ['2026-12-24', 'Winter Recess', 'calendar'], ['2026-12-25', 'Family', 'settings'], ['2026-12-26', 'Winter Recess', 'calendar']]);
  });
});

describe('days off school in the day service', () => {
  const boot = async (at: string) => {
    const app = await testApp({ at, only: ['day', 'google'] });
    await app.req('PATCH', '/api/settings/day', { fixedBlocks: blocks });
    return { app, day: app.ctx.service<DayService>('day'), g: app.ctx.service<GoogleService>('google') };
  };

  it('winter recess on the school calendar: no school block, no school-night stop, more free time', async () => {
    const { app, day, g } = await boot('2026-12-21T16:00:00-05:00');
    await g.sync();
    g.mock()!.addFromPhone(HUNTER, { summary: 'Winter Recess (schools closed)', start: { date: '2026-12-24' }, end: { date: '2027-01-02' }, transparency: 'transparent' });
    g.mock()!.addFromPhone(HUNTER, { summary: 'Last day before winter recess', start: { date: '2026-12-23' }, end: { date: '2026-12-24' }, transparency: 'transparent' });
    await g.sync();

    // Not one of your school calendars yet: nothing changes.
    expect(day.isSchoolDay('2026-12-24')).toBe(true);

    await app.req('PATCH', '/api/settings/day', { schoolCalendars: [HUNTER] });
    expect(day.isSchoolDay('2026-12-23')).toBe(true);   // "last day before…" is a school day
    expect(day.isSchoolDay('2026-12-24')).toBe(false);
    expect(day.isSchoolDay('2027-01-01')).toBe(false);
    expect(day.isSchoolDay('2027-01-04')).toBe(true);
    expect(day.anchors('2026-12-22').schoolNight).toBe(true);
    expect(day.anchors('2026-12-23').schoolNight).toBe(false); // the evening before the first day off
    expect(day.anchors('2027-01-03').schoolNight).toBe(true);  // Sunday before school starts again

    const wed = day.capacity('2026-12-23'), thu = day.capacity('2026-12-24');
    const fixed = (c: typeof wed) => c.busy.filter((b) => b.source === 'fixed').map((b) => b.label);
    expect(fixed(wed)).toEqual(['School', 'Lab']);
    expect(fixed(thu)).toEqual(['Lab']);
    // The 7h17 school block is free time again; the mock's Thursday Red Cross meeting (50 min) still counts.
    expect(thu.freeMin - wed.freeMin).toBe(437 - 50);
    expect(day.timeline('2026-12-24').filter((i) => i.allDay).map((i) => i.title)).toContain('Winter Recess (schools closed)');

    const week = day.week('2026-12-20');
    expect(week.weekdaysWithoutCapacity).not.toContain('2026-12-24');

    const res = await app.req('GET', '/api/day/days-off?from=2026-12-20&to=2027-01-05');
    expect(res.json.map((d: any) => d.date)).toEqual(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28',
      '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
  });

  it('drops the Blocks-calendar copy of a school block on a day off, but not on a school day', async () => {
    const { app, day, g } = await boot('2026-12-21T16:00:00-05:00');
    await g.sync();
    await g.ensureAppCalendar('blocks', 'main', 'Margin · Blocks');
    const copy = (date: string) => ({ kind: 'gcal.event.create', title: 'School', payload: {
      title: 'School', start: `${date}T06:45:00-05:00`, end: `${date}T14:02:00-05:00`, marginKind: 'fixed', marginFixedId: 'school-mwth' } });
    const set = app.ctx.changes.propose({ source: 'user', title: 'Blocks', changes: [copy('2026-12-23'), copy('2026-12-24')] });
    expect((await app.ctx.changes.apply(set.id)).status).toBe('applied');
    await app.req('PATCH', '/api/settings/day', { daysOffSchool: [{ start: '2026-12-24', end: '2027-01-01', label: 'Winter recess' }] });

    const wed = day.timeline('2026-12-23').filter((i) => i.title === 'School');
    expect(wed).toHaveLength(1);
    expect(wed[0].source).toBe('calendar');
    const thu = day.timeline('2026-12-24');
    expect(thu.filter((i) => i.title === 'School')).toHaveLength(0);
    expect(thu.find((i) => i.allDay)).toMatchObject({ title: 'No school · Winter recess', busy: false });
    const busy = day.capacity('2026-12-24').busy.map((b) => b.label);
    expect(busy).toContain('Lab');
    expect(busy).not.toContain('School');
  });

  it('a range you enter works without Google, across the Nov 1 change', async () => {
    const { app, day } = await boot('2026-10-30T12:00:00-04:00');
    await app.req('PATCH', '/api/settings/day', {
      daysOffSchool: [{ start: '2026-11-02', end: '2026-11-03', label: 'Election break' }],
      weekdayWake: ['08:00', null, null, null, null, null, null], // Mondays: wake at 8
    });
    expect(day.isSchoolDay('2026-11-02')).toBe(false);
    expect(day.isSchoolDay('2026-11-04')).toBe(true);
    // Sun Nov 1 (25 hours) → Mon Nov 2 off: not a school night, so the Monday wake can move the stop later.
    const sun = day.anchors('2026-11-01');
    expect(sun.schoolNight).toBe(false);
    expect(t(sun.lightsOut)).toBe('2026-11-01 23:30 EST');
    expect(t(sun.hardStop)).toBe('2026-11-01 22:30 EST');
    // A week later Monday is a school day again: the later Monday wake can't push the stop past 9:00 PM.
    const next = day.anchors('2026-11-08');
    expect(next.schoolNight).toBe(true);
    expect(t(next.hardStop)).toBe('2026-11-08 21:00 EST');
    // Sat Oct 31 → Sun Nov 1 is untouched: the fall-back night keeps its 9:00 PM stop.
    expect(t(day.anchors('2026-10-31').hardStop)).toBe('2026-10-31 21:00 EDT');
    const mon = day.timeline('2026-11-02');
    expect(mon.some((i) => i.title === 'School')).toBe(false);
    expect(mon.filter((i) => i.allDay).map((i) => i.title)).toEqual(['No school · Election break']);
  });
});
