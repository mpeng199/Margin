import { useEffect, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import { defineWebModule } from '@web/lib/module';
import { useApi, useAction } from '@web/lib/query';
import { useDay, useNow } from '@web/lib/hooks';
import { Section, Group, Item, Button, Sheet, Input, Tag, Banner, InfoTip, Why, HoursMinutes } from '@web/ui';
import { dt, fmtTime, fmtTimeShort } from '@web/lib/format';
import type { TimelineItem } from '../manifest';
import { DaySettingsPanel } from './BlocksEditor';

/** The signature: the sky over the day. Daylight until the stop, dusk until lights-out; the gradient follows the hour. */
function Horizon() {
  const day = useDay();
  const now = useNow(15_000);
  const timeline = useApi<TimelineItem[]>(day.data ? `/api/day/timeline?date=${day.data.date}` : null);
  const [late, setLate] = useState(false);
  const search = useSearch();
  const [, navigate] = useLocation();
  useEffect(() => { // ⌘K → Work Late Tonight… lands here with ?late=1
    if (new URLSearchParams(search).get('late') === '1') { setLate(true); navigate('/today', { replace: true }); }
  }, [search]);
  const d = day.data;
  if (!d) return null;
  const a = d.anchors;
  const t0 = dt(a.wake).toMillis();
  const t1 = dt(a.lightsOut).toMillis();
  const span = t1 - t0;
  const pos = (iso: string | number) => `${Math.max(0, Math.min(100, (((typeof iso === 'number' ? iso : dt(iso).toMillis()) - t0) / span) * 100))}%`;
  const stopPct = pos(a.effectiveStop);
  const toStop = Math.round((dt(a.effectiveStop).toMillis() - now) / 60000);
  const sky = toStop <= 0 ? 'dusk' : toStop <= 120 ? 'golden' : dt(d.now).hour < 12 ? 'morning' : 'afternoon';
  const busy = (timeline.data ?? []).filter((i) => i.busy && !i.allDay);
  return (
    <section className="sky" data-sky={sky} aria-label="Your day">
      <div className="sky-head">
        <div>
          <div className="sky-count num">{toStop > 0 ? <HoursMinutes min={toStop} /> : 'Stop'}</div>
          <div className="sky-label">{toStop > 0 ? `until your stop at ${fmtTime(a.effectiveStop)}` : `Your stop was ${fmtTime(a.effectiveStop)}`}</div>
        </div>
        <div className="row">
          {d.lateNight && <Tag tone="dusk">Working late +{d.lateNight.extensionMin}m</Tag>}
          {!d.lateNight && d.mode === 'day' && d.lateNightAvailable.allowed && <Button variant="plain" onClick={() => setLate(true)}>Work Late Tonight…</Button>}
          <InfoTip label="What happens at the stop?"><Why source="Bennett 2018">At your stop, work views close until morning. Detaching after hours has the strongest link to lower fatigue.</Why></InfoTip>
        </div>
      </div>
      <div className="horizon" aria-hidden="true">
        <div className="horizon-day" style={{ width: stopPct }} />
        <div className="horizon-dusk" style={{ left: stopPct }} />
        {busy.map((b) => (
          <div key={b.id} className="horizon-busy" style={{ left: pos(b.start), width: `calc(${pos(b.end)} - ${pos(b.start)})` }} title={`${b.title} ${fmtTimeShort(b.start)}–${fmtTimeShort(b.end)}`} />
        ))}
        <div className="horizon-stop" style={{ left: stopPct }} />
        {now > t0 && now < t1 && <div className="horizon-now" style={{ left: pos(now) }} />}
      </div>
      <div className="horizon-labels small num">
        <span>Wake {fmtTime(a.wake)}</span>
        <span>Lights-out {fmtTime(a.lightsOut)}</span>
      </div>
      {a.notes.map((n) => <p key={n} className="small muted sky-note">{n}</p>)}
      <LateNightSheet open={late} onClose={() => setLate(false)} />
    </section>
  );
}

function LateNightSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const day = useDay();
  const [reason, setReason] = useState('');
  const declare = useAction('post', '/api/day/late-night', () => onClose());
  const d = day.data;
  if (!d) return null;
  const ext = 60;
  const can = d.lateNightAvailable.allowed && !d.lateNight && d.mode === 'day';
  return (
    <Sheet open={open} onClose={onClose} title="Work late tonight"
      subtitle={can ? `Your stop moves up to ${ext} minutes later. Lights-out stays at ${fmtTime(d.anchors.lightsOut)}. One a week, chosen before 4 PM.`
        : d.lateNight ? 'You’re already working late tonight.' : d.lateNightAvailable.reason ?? 'Not available right now.'}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!can || !reason.trim() || declare.isPending} onClick={() => declare.mutate({ reason } as any)}>Work Late Tonight</Button></>}>
      <Input style={{ width: '100%' }} autoFocus placeholder="What needs the extra time?" value={reason} onChange={(e) => setReason(e.target.value)} />
      <p className="small muted" style={{ marginTop: 10 }}>Anything that still doesn’t fit goes to triage, not into the night.</p>
    </Sheet>
  );
}

function TimelineWidget() {
  const day = useDay();
  const now = useNow(30_000);
  const q = useApi<TimelineItem[]>(day.data ? `/api/day/timeline?date=${day.data.date}` : null);
  const items = q.data ?? [];
  const allDay = items.filter((i) => i.allDay);
  const timed = items.filter((i) => !i.allDay);
  return (
    <Section title="Schedule">
      <Group>
        {allDay.map((i) => (
          <Item key={i.id}><span className="tl-swatch" style={{ background: i.color ?? 'var(--ink-3)' }} /><div className="title ellipsis">{i.title}</div><span className="meta">All day</span></Item>
        ))}
        {timed.map((i) => {
          const past = dt(i.end).toMillis() < now;
          const live = dt(i.start).toMillis() <= now && !past;
          return (
            <Item key={i.id} className={past ? 'tl-past' : ''}>
              <span className="tl-time num">{fmtTimeShort(i.start)}</span>
              <span className="tl-swatch" style={{ background: i.color ?? (i.source === 'fixed' ? 'var(--ink-3)' : 'var(--accent)') }} />
              <div className="title">
                <div className="ellipsis">{i.title}</div>
                <div className="sub">{fmtTimeShort(i.start)}–{fmtTime(i.end)}{i.calendarName ? ` · ${i.calendarName}` : i.source === 'fixed' ? ' · Fixed block' : ''}</div>
              </div>
              {live && <Tag tone="accent">Now</Tag>}
            </Item>
          );
        })}
        {!items.length && <div className="empty">Nothing on the calendar today.</div>}
      </Group>
    </Section>
  );
}

/** Plainly says when weekday capacity is near zero, per the spec. */
function NoCapacityBanner() {
  const week = useApi<{ weekdaysWithoutCapacity: string[] }>('/api/day/week');
  const n = week.data?.weekdaysWithoutCapacity.length ?? 0;
  if (n < 2) return null;
  return (
    <Banner tone="amber" icon="TriangleAlert" why="Changing workload beats coping techniques (Panagioti 2017, 20 trials).">
      <strong>{n} weekdays this week have almost no free time before your stop.</strong> Squeezing sleep isn’t an option. Which commitment changes?
    </Banner>
  );
}

export default defineWebModule({
  id: 'day',
  widgets: { horizon: Horizon, timeline: TimelineWidget, 'no-capacity': NoCapacityBanner },
  settingsPanel: DaySettingsPanel,
  settingsPanelAfter: true,
  settingsHide: ['fixedBlocks', 'schoolCalendars', 'dayOffWords', 'dayOffExcept', 'daysOffSchool'],
  commands: [
    { id: 'late-night', label: 'Work Late Tonight…', group: 'Day', keywords: ['late night', 'stay late', 'later stop', 'extend stop'], run: () => '/today?late=1' },
  ],
});
