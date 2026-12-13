import { useEffect, useState } from 'react';
import { DateTime } from 'luxon';
import { Section, Group, Item, Button, Input, Toggle, Icon, toast } from '@web/ui';
import { useApi, queryClient } from '@web/lib/query';
import { useEnabled } from '@web/lib/hooks';
import { api } from '@web/lib/api';
import { fmtDay, serverNow } from '@web/lib/format';
import type { DayOff } from '../daysoff';
import './daysoff.css';

interface Range { start: string; end: string; label: string }
interface Draft { schoolCalendars: string[]; daysOffSchool: Range[]; dayOffWords: string; dayOffExcept: string }
interface Cal { id: string; summary: string; color: string | null; appKind: string | null }

const pick = (s: Draft): Draft => ({ schoolCalendars: s.schoolCalendars, daysOffSchool: s.daysOffSchool, dayOffWords: s.dayOffWords, dayOffExcept: s.dayOffExcept });
const nextDate = (d: string) => DateTime.fromISO(d).plus({ days: 1 }).toISODate()!;

/** Consecutive days off with the same name, as one line: "Thu, Dec 24 – Fri, Jan 1". */
function spans(days: DayOff[]) {
  const out: { first: string; last: string; label: string; where: string }[] = [];
  for (const d of days) {
    const prev = out[out.length - 1];
    if (prev && prev.label === d.label && nextDate(prev.last) === d.date) prev.last = d.date;
    else out.push({ first: d.date, last: d.date, label: d.label, where: d.source === 'calendar' ? d.calendar ?? 'Calendar' : 'Entered here' });
  }
  return out;
}

/** Settings → Day anchors: which calendars list days off school, ranges entered by hand, and what's coming up. */
export function DaysOffPanel() {
  const settings = useApi<Draft>('/api/settings/day');
  const google = useEnabled('google');
  const cals = useApi<Cal[]>(google ? '/api/google/calendars' : null);
  const upcoming = useApi<DayOff[]>('/api/day/days-off');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [wordsOpen, setWordsOpen] = useState(false);
  useEffect(() => { if (settings.data) setDraft(pick(settings.data)); }, [settings.data]);
  if (!draft || !settings.data) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(pick(settings.data));
  const save = async () => {
    const bad = draft.daysOffSchool.find((r) => !r.start || !r.end || r.end < r.start);
    if (bad) { toast('Each range needs a first and last day, with the last on or after the first.'); return; }
    try { await api.patch('/api/settings/day', draft); toast('Saved'); void queryClient.invalidateQueries(); }
    catch (e: any) { toast(e.message); }
  };
  const ranges = draft.daysOffSchool;
  const setRange = (i: number, patch: Partial<Range>) => setDraft({ ...draft, daysOffSchool: ranges.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const calendars = (cals.data ?? []).filter((c) => !c.appKind); // Margin's own calendars never list days off
  const coming = spans(upcoming.data ?? []);

  return (
    <Section title="Days off school" why="On a day off school, school blocks don’t count against your free time, and the evening before isn’t a school night."
      end={<><Button disabled={!dirty} onClick={() => setDraft(pick(settings.data!))}>Revert</Button><Button variant="primary" disabled={!dirty} onClick={save}>Save</Button></>}>
      {calendars.length > 0 && (
        <>
          <p className="dayoff-caption muted small">Calendars that list days off. An all-day event like “No School” or “Winter Recess” on one of these marks the day.</p>
          <Group>
            {calendars.map((c) => {
              const on = draft.schoolCalendars.includes(c.id);
              return (
                <Item key={c.id}>
                  <span className="tl-swatch" style={{ background: c.color ?? 'var(--ink-3)' }} />
                  <div className="title ellipsis">{c.summary}</div>
                  <Toggle checked={on} label={`${c.summary} lists days off school`}
                    onChange={(v) => setDraft({ ...draft, schoolCalendars: v ? [...draft.schoolCalendars, c.id] : draft.schoolCalendars.filter((x) => x !== c.id) })} />
                </Item>
              );
            })}
          </Group>
        </>
      )}
      <p className="dayoff-caption muted small">Days off you enter yourself.</p>
      <Group>
        {ranges.map((r, i) => (
          <Item key={i} className="day-block">
            <Input type="date" value={r.start} aria-label="First day off" onChange={(e) => setRange(i, { start: e.target.value, end: r.end && r.end >= e.target.value ? r.end : e.target.value })} />
            <span className="faint">–</span>
            <Input type="date" value={r.end} min={r.start} aria-label="Last day off" onChange={(e) => setRange(i, { end: e.target.value })} />
            <Input value={r.label} placeholder="Winter recess" aria-label="Name of these days off" style={{ flex: 1, minWidth: 0 }} onChange={(e) => setRange(i, { label: e.target.value })} />
            <button className="btn icon" aria-label={`Remove ${r.label || 'these days off'}`} onClick={() => setDraft({ ...draft, daysOffSchool: ranges.filter((_, j) => j !== i) })}><Icon name="X" size={14} /></button>
          </Item>
        ))}
        {!ranges.length && <div className="empty">None entered.</div>}
      </Group>
      <div className="dayoff-actions">
        <Button icon="Plus" onClick={() => { const d = DateTime.fromMillis(serverNow()).toISODate()!; setDraft({ ...draft, daysOffSchool: [...ranges, { start: d, end: d, label: '' }] }); }}>Add Days Off</Button>
        {calendars.length > 0 && <Button variant="plain" aria-expanded={wordsOpen} onClick={() => setWordsOpen(!wordsOpen)}>{wordsOpen ? 'Hide Matching Words' : 'Matching Words…'}</Button>}
      </div>
      {calendars.length > 0 && wordsOpen && (
        <Group className="dayoff-words">
          <Item>
            <div className="title"><div>Counts as a day off</div><div className="sub">Separate with commas. Whole words, any case.</div></div>
            <Input value={draft.dayOffWords} aria-label="Words that mark a day off" style={{ width: 300 }} onChange={(e) => setDraft({ ...draft, dayOffWords: e.target.value })} />
          </Item>
          <Item>
            <div className="title"><div>Unless it also says</div><div className="sub">So “Last day before winter recess” stays a school day.</div></div>
            <Input value={draft.dayOffExcept} aria-label="Words that keep it a school day" style={{ width: 300 }} onChange={(e) => setDraft({ ...draft, dayOffExcept: e.target.value })} />
          </Item>
        </Group>
      )}
      <p className="dayoff-caption muted small">Next 90 days{dirty ? ', as last saved' : ''}.</p>
      <Group>
        {coming.map((s) => (
          <Item key={s.first}>
            <div className="title">
              <div className="ellipsis">{s.label}</div>
              <div className="sub">{s.first === s.last ? fmtDay(s.first) : `${fmtDay(s.first)} – ${fmtDay(s.last)}`} · {s.where}</div>
            </div>
          </Item>
        ))}
        {!coming.length && <div className="empty">No days off school found.</div>}
      </Group>
    </Section>
  );
}
