import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { useLocation } from 'wouter';
import { defineWebModule } from '@web/lib/module';
import { Page } from '@web/app/Page';
import { useApi, useAction } from '@web/lib/query';
import { api } from '@web/lib/api';
import { useDay, useNow, useHotkey, useSettings } from '@web/lib/hooks';
import { Section, Group, Item, Button, Input, TextArea, Segmented, Tag, Why, Banner, Empty, Step, HoursMinutes, InfoTip, Icon, Disclosure, toast } from '@web/ui';
import { dt, fmtTime, fmtTimeShort, fmtDayLong, relDay, relDayLower } from '@web/lib/format';
import type { ShutdownState, ShutdownSummary, Evaluation, LightTask, DeadlineRow, Suggestion } from '../flow';
import type { RitualStep } from '../../rituals/defaults';
import { coverage, type Auto } from '../cover';
import './shutdown.css';

// ------------------------------------------------------------------ the draft (kept in the browser, mirrored to the server so Esc is safe)
type When = 'tomorrow' | 'date' | 'week' | 'someday';
type Decision = '' | 'first' | 'slot' | 'delegate' | 'drop';
interface DItem { text: string; nextAction: string; when: When; date: string; time: string; mustDo: boolean }
interface DCarry { mode: 'none' | 'carry' | 'triage'; nextAction: string; decision: Decision; time: string; owner: string; reason: string }
interface DDecision { key: string; status: 'covered' | 'moved' | 'risk'; date?: string; time?: string; reason?: string }
interface Draft { step: number; dump: string; items: DItem[]; carry: Record<string, DCarry>; mustDos: string[]; decisions: Record<string, DDecision>; phoneOut: boolean }
interface P { s: ShutdownState; d: Draft; set: (f: (d: Draft) => Draft) => void; ev: Evaluation | null; stepNo: (id: string) => number }

const emptyDraft = (): Draft => ({ step: 0, dump: '', items: [], carry: {}, mustDos: [], decisions: {}, phoneOut: false });
const blankCarry = (): DCarry => ({ mode: 'none', nextAction: '', decision: '', time: '', owner: '', reason: '' });
const blankItem = (text: string): DItem => ({ text, nextAction: '', when: 'tomorrow', date: '', time: '', mustDo: false });

/** One item per line, bullets and numbers stripped, repeats dropped; items already worked on keep their answers. */
function reconcile(dump: string, items: DItem[]): DItem[] {
  const seen = new Set<string>();
  const out: DItem[] = [];
  for (const raw of dump.split('\n')) {
    const text = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim().slice(0, 300);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(items.find((i) => i.text === text) ?? blankItem(text));
  }
  return out;
}
const canMust = (it: DItem, planDate: string) => it.when === 'tomorrow' || (it.when === 'date' && it.date === planDate);
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** "tomorrow", or the weekday when the next work day is after the off-day. */
const dayWord = (s: ShutdownState) => (s.planLabel === 'Tomorrow' ? 'tomorrow' : s.planLabel);

function buildPayload(d: Draft, s: ShutdownState) {
  const carryIds = new Set(s.carry.map((c) => c.id));
  const must = new Map(s.carry.map((c) => [c.id, c.mustTriage]));
  const eff = Object.entries(d.carry).filter(([id]) => carryIds.has(id)).map(([id, c]) => [id, must.get(id) ? { ...c, mode: 'triage' as const } : c] as const);
  return {
    items: d.items.filter((i) => i.text.trim()).map((i) => ({
      text: i.text.trim(), nextAction: i.nextAction.trim(), when: i.when,
      date: i.when === 'date' && i.date ? i.date : undefined,
      time: (i.when === 'tomorrow' || i.when === 'date') && i.time ? i.time : undefined,
      mustDo: i.mustDo && canMust(i, s.planDate),
    })),
    carry: eff.filter(([, c]) => c.mode === 'carry').map(([taskId, c]) => ({ taskId, nextAction: c.nextAction.trim() })),
    triage: eff.filter(([, c]) => c.mode === 'triage' && c.decision).map(([taskId, c]) => ({
      taskId, decision: c.decision as Exclude<Decision, ''>,
      time: c.decision === 'slot' && c.time ? c.time : undefined,
      owner: c.decision === 'delegate' && c.owner.trim() ? c.owner.trim() : undefined,
      reason: c.decision === 'drop' && c.reason.trim() ? c.reason.trim() : undefined,
    })),
    mustDos: d.mustDos,
    decisions: Object.values(d.decisions),
    phoneOut: d.phoneOut,
  };
}

// ------------------------------------------------------------------ steps
// Ritual step ids the flow knows how to render. Others (added in Settings → Rituals) show as a plain prompt.
const REQUIRED = ['actions', 'deadlines', 'phone'];
const FALLBACK: Record<string, string> = {
  actions: 'Give each item a next action and a day or slot',
  deadlines: 'Confirm every deadline in the next 72 hours is covered',
  phone: 'Phone goes out of the bedroom',
};
/** The rules (a next action per item, deadlines covered, phone out) hold even if their steps were removed from the ritual. */
function resolveSteps(steps: RitualStep[]): RitualStep[] {
  const out = [...steps];
  const missing = REQUIRED.filter((k) => !steps.some((x) => x.id === k)).map((k) => ({ id: k, label: FALLBACK[k] }));
  out.splice(Math.max(out.length - 1, 0), 0, ...missing);
  return out;
}

const LEDE: Record<string, string> = {
  dump: 'Write down everything still open in your head: school, projects, errands, things you’re afraid of forgetting. One per line. Don’t sort anything yet.',
  actions: 'Each item gets one physical next step and a day. Then it can stop running in the background.',
  'must-dos': 'Pick the few things that make tomorrow a good day if they’re done. Three at most.',
  tomorrow: 'A look at what’s fixed, so nothing about tomorrow is a surprise.',
  deadlines: 'Anything due in the next 72 hours needs a plan, or a decision to let it go.',
  phone: 'Charge it somewhere outside the bedroom, like the kitchen or hallway.',
  // Nothing is saved until the button works, so this step describes what it will do, not what's done.
  complete: 'Here’s what Shutdown Complete does. It also logs the time.',
};

// ------------------------------------------------------------------ 1. brain dump
function DumpStep({ d, set }: P) {
  const n = reconcile(d.dump, []).length;
  return (
    <>
      <TextArea className="sd-dump" autoFocus aria-label="Open loops, one per line" placeholder={'Email Dr. Lim about the beads\nAsk about the SHP deadline\nPermission slip'} value={d.dump} onChange={(e) => set((x) => ({ ...x, dump: e.target.value }))} />
      <p className="sd-sub">{n === 0 ? 'Nothing open? Continue.' : `${n} ${n === 1 ? 'item' : 'items'}`}</p>
    </>
  );
}

// ------------------------------------------------------------------ 2. next action + day, carry/triage
const WHEN: { value: When; label: string }[] = [
  { value: 'tomorrow', label: 'Tomorrow' }, { value: 'date', label: 'Date' }, { value: 'week', label: 'This Week' }, { value: 'someday', label: 'Someday' },
];
const DECISIONS: { value: Exclude<Decision, ''>; label: string }[] = [
  { value: 'first', label: 'Do First' }, { value: 'slot', label: 'Fixed Slot' }, { value: 'delegate', label: 'Delegate' }, { value: 'drop', label: 'Drop' },
];

/** Enter in a next-action field moves on to the next empty one, then to Continue: the whole step from the keyboard. */
function onToNext(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const here = e.currentTarget;
  const all = [...(here.closest('.sd-body')?.querySelectorAll<HTMLInputElement>('input[data-next-action]') ?? [])];
  const at = all.indexOf(here);
  const next = [...all.slice(at + 1), ...all.slice(0, at)].find((x) => !x.value.trim());
  if (next) next.focus();
  else document.querySelector<HTMLButtonElement>('.sd-foot .btn.primary:not(:disabled)')?.focus();
}

/** What "Leave As Is" does: nothing. The task keeps its date in Todoist; the deadline step still asks about it if it's due soon. */
function leaveNote(t: LightTask, s: ShutdownState, askedIn: number | null) {
  const stays = !t.due ? 'Stays in Todoist with no date'
    : t.due < s.date ? 'Stays overdue in Todoist'
    : `Stays due ${t.due === s.date ? 'today' : relDayLower(t.due)} in Todoist`;
  return askedIn ? `${stays}. Step ${askedIn} asks whether it’s covered.` : `${stays}.`;
}

function ItemCard({ it, s, patch, autoFocus }: { it: DItem; s: ShutdownState; patch: (p: Partial<DItem>) => void; autoFocus: boolean }) {
  // A line that already is the first physical step doesn't need typing twice; the field keeps focus to add when or where.
  const useLine = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const field = e.currentTarget.closest('.sd-card')?.querySelector<HTMLInputElement>('input[data-next-action]');
    patch({ nextAction: it.text });
    requestAnimationFrame(() => { if (field) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); } });
  };
  return (
    <Group pad className="sd-card">
      <div className="sd-card-head">
        <div className="sd-card-title">{it.text}</div>
        {!it.nextAction.trim() && <Button variant="plain" size="small" aria-label={`Use as next action: ${it.text}`} onClick={useLine}>Use as Next Action</Button>}
      </div>
      <Input data-next-action="" autoFocus={autoFocus} aria-label={`Next action for ${it.text}`} placeholder="Next action: the first physical step" value={it.nextAction}
        onChange={(e) => patch({ nextAction: e.target.value })} onKeyDown={onToNext} />
      <div className="sd-controls">
        <Segmented<When> label={`When for ${it.text}`} value={it.when} options={WHEN.map((w) => (w.value === 'tomorrow' ? { ...w, label: s.planLabel } : w))}
          onChange={(v) => patch({ when: v, mustDo: v === 'tomorrow' ? it.mustDo : false })} />
        {it.when === 'date' && <Input type="date" aria-label="Date" min={s.date} value={it.date} onChange={(e) => patch({ date: e.target.value, mustDo: it.mustDo && e.target.value === s.planDate })} />}
        {(it.when === 'tomorrow' || it.when === 'date') && <Input type="time" aria-label="Time (optional)" value={it.time} onChange={(e) => patch({ time: e.target.value })} />}
      </div>
    </Group>
  );
}

function CarryRow({ t, s, c, patch, askedIn }: { t: LightTask & { mustTriage: boolean }; s: ShutdownState; c: DCarry; patch: (p: Partial<DCarry>) => void; askedIn: number | null }) {
  const mode = t.mustTriage ? 'triage' : c.mode;
  const [chose, setChose] = useState(false); // focus the next-action field when Carry is picked here, not when a saved draft opens
  const choose = (v: DCarry['mode']) => {
    setChose(true);
    // Carrying again keeps the next action saved last time; edit it if it moved on.
    patch(v === 'carry' && !c.nextAction.trim() && t.nextAction ? { mode: v, nextAction: t.nextAction } : { mode: v });
  };
  return (
    <Group pad className="sd-card">
      <div className="row between">
        <div className="grow">
          <div className="sd-card-title">{t.content}</div>
          <div className="sd-sub">{t.projectName}{t.carryCount ? ` · carried ${t.carryCount} ${t.carryCount === 1 ? 'time' : 'times'}` : ''}</div>
        </div>
        {t.mustTriage && <Tag tone="amber">Decide, don’t carry</Tag>}
      </div>
      {!t.mustTriage && (
        <Segmented<DCarry['mode']> label={`What to do with ${t.content}`} value={mode} onChange={choose}
          options={[{ value: 'none', label: 'Leave As Is' }, { value: 'carry', label: `Carry to ${s.planLabel}` }, { value: 'triage', label: 'Triage' }]} />
      )}
      {mode === 'none' && <p className="sd-sub">{leaveNote(t, s, askedIn)}</p>}
      {mode === 'carry' && (
        <Input data-next-action="" autoFocus={chose} aria-label={`Next action for ${t.content}`} placeholder="Next action: the first physical step" value={c.nextAction}
          onChange={(e) => patch({ nextAction: e.target.value })} onKeyDown={onToNext} />
      )}
      {mode === 'triage' && (
        <div className="sd-controls">
          <Segmented<Decision> label={`Triage ${t.content}`} value={c.decision} onChange={(v) => patch({ decision: v })} options={DECISIONS} />
          {c.decision === 'slot' && <Input type="time" aria-label="Time" value={c.time} onChange={(e) => patch({ time: e.target.value })} />}
          {c.decision === 'delegate' && <Input className="wide" aria-label="Who owns it" placeholder="Who owns it?" value={c.owner} onChange={(e) => patch({ owner: e.target.value })} />}
          {c.decision === 'drop' && <Input className="wide" aria-label="Reason (optional)" placeholder="Why drop it? (optional)" value={c.reason} onChange={(e) => patch({ reason: e.target.value })} />}
        </div>
      )}
    </Group>
  );
}

function ActionsStep({ s, d, set, ev, stepNo }: P) {
  const suggest = useAction<{ items: string[] }, { suggestions: Suggestion[] }>('post', '/api/shutdown/suggest', (out) => {
    const sg = out?.suggestions ?? [];
    set((x) => ({
      ...x,
      items: x.items.map((it, idx) => {
        const m = sg.find((y) => y.index === idx);
        if (!m || it.nextAction.trim()) return it;
        return { ...it, nextAction: m.nextAction, when: m.when ?? it.when, date: m.date ?? it.date, time: m.time ?? it.time };
      }),
    }));
    toast(sg.length ? `Filled in ${sg.length} next ${sg.length === 1 ? 'action' : 'actions'}. Edit anything that’s off.` : 'No suggestions this time.');
  });
  const setItem = (i: number, p: Partial<DItem>) => set((x) => ({ ...x, items: x.items.map((it, k) => (k === i ? { ...it, ...p } : it)) }));
  const patchCarry = (id: string, p: Partial<DCarry>) => set((x) => ({ ...x, carry: { ...x.carry, [id]: { ...(x.carry[id] ?? blankCarry()), ...p } } }));
  if (!d.items.length && !s.carry.length) return <Empty>Nothing to plan. Continue.</Empty>;
  // A task left as is still comes up in the deadline step when it's due soon and nothing else covers it.
  const cov = coverage(buildPayload(d, s));
  const rows = ev?.deadlines ?? s.deadlines;
  const later = stepNo('deadlines') > stepNo('actions') ? stepNo('deadlines') : null;
  const askedIn = (id: string) => (later && rows.some((r) => r.taskId === id && !cov.auto(r)) ? later : null);
  const firstEmpty = d.items.findIndex((it) => !it.nextAction.trim());
  return (
    <>
      {d.items.length > 0 && (
        <Section
          title="From your brain dump"
          end={s.aiEnabled ? <Button icon="Sparkles" disabled={suggest.isPending} onClick={() => suggest.mutate({ items: d.items.map((i) => i.text) })}>Suggest Next Actions</Button> : undefined}
        >
          {d.items.map((it, i) => <ItemCard key={it.text} it={it} s={s} patch={(p) => setItem(i, p)} autoFocus={i === firstEmpty} />)}
        </Section>
      )}
      {s.carry.length > 0 && (
        <Section title="Unfinished from today" why="A task carried three times needs a decision, not another day (Masicampo & Baumeister 2011).">
          {s.carry.map((t) => <CarryRow key={t.id} t={t} s={s} c={d.carry[t.id] ?? blankCarry()} patch={(p) => patchCarry(t.id, p)} askedIn={askedIn(t.id)} />)}
        </Section>
      )}
    </>
  );
}

// ------------------------------------------------------------------ 3. tomorrow's must-dos
/** A whole row that toggles: one checkbox control, so nothing interactive sits inside another. */
function PickRow({ checked, disabled, onToggle, title, sub, tag }: { checked: boolean; disabled?: boolean; onToggle: () => void; title: string; sub: string; tag?: ReactNode }) {
  const id = useId();
  return (
    <button type="button" role="checkbox" aria-checked={checked} disabled={disabled} className="item sd-pick" onClick={onToggle}
      aria-labelledby={`${id}t`} aria-describedby={`${id}s`}>
      <span className="check" aria-hidden="true"><Icon name="Check" size={11} strokeWidth={3} /></span>
      <span className="title"><span id={`${id}t`}>{title}</span><span className="sub" id={`${id}s`}>{sub}</span></span>
      {tag}
    </button>
  );
}

/** Must-dos for the plan date as this shutdown stands: "Do First" decisions, step 3 picks and brain-dump items. */
function mustDoTotal(d: Draft, s: ShutdownState) {
  const p = buildPayload(d, s);
  return coverage(p).must.size + p.items.filter((i) => i.mustDo).length;
}
/** Anything to pick from in step 3 (tasks dropped or delegated in step 2 aren't offered). */
function mustDoChoices(d: Draft, s: ShutdownState) {
  const gone = coverage(buildPayload(d, s)).gone;
  return { items: d.items.map((it, i) => ({ it, i })).filter(({ it }) => canMust(it, s.planDate)), tasks: s.candidates.filter((t) => !gone.has(t.id)) };
}

function MustDosStep({ s, d, set, ev }: P) {
  const p = buildPayload(d, s);
  const forced = new Set(p.triage.filter((t) => t.decision === 'first').map((t) => t.taskId));
  const cap = ev?.cap ?? s.cap;
  const total = mustDoTotal(d, s);
  const toggleTask = (id: string) => set((x) => ({ ...x, mustDos: x.mustDos.includes(id) ? x.mustDos.filter((y) => y !== id) : [...x.mustDos, id] }));
  const toggleItem = (i: number) => set((x) => ({ ...x, items: x.items.map((it, k) => (k === i ? { ...it, mustDo: !it.mustDo } : it)) }));
  const { items, tasks } = mustDoChoices(d, s);
  const none = !items.length && !tasks.length;
  return (
    <Section title={`${s.planLabel}’s must-dos`} end={<span className={`num ${total > cap ? '' : 'muted'} small`} style={total > cap ? { color: 'var(--amber)' } : undefined}>{total} of {cap}</span>}
      footer={!none && total === 0 ? `No must-dos for ${dayWord(s)}. You can pick them when you plan the day.` : undefined}>
      <Group>
        {items.map(({ it, i }) => (
          <PickRow key={`n:${it.text}`} checked={it.mustDo} onToggle={() => toggleItem(i)} title={it.text} sub={`New · ${it.nextAction || 'no next action yet'}`} />
        ))}
        {tasks.map((t) => (
          <PickRow key={t.id} checked={forced.has(t.id) || d.mustDos.includes(t.id)} disabled={forced.has(t.id)} onToggle={() => toggleTask(t.id)} title={t.content}
            sub={`${t.projectName}${t.due ? ` · due ${relDayLower(t.due)}` : ''}${t.estimateMin ? ` · ${t.estimateMin}m` : ''}`}
            tag={forced.has(t.id) ? <Tag tone="accent">Do First</Tag> : undefined} />
        ))}
        {none && <Empty>Nothing is due for {dayWord(s)} yet. Continue.</Empty>}
      </Group>
    </Section>
  );
}

// ------------------------------------------------------------------ 4. glance at tomorrow
function TomorrowStep({ s }: P) {
  const v = s.tomorrowView;
  const sameDay = s.planDate === v.date;
  return (
    <>
      <div>
        <div className="sd-stat">{fmtDayLong(v.date)}</div>
        <p className="sd-sub" style={{ marginTop: 6 }}>
          {v.isOffDay
            ? `It’s your day off. Nothing to prepare.${sameDay ? '' : ` Your next work day is ${s.planLabel}.`}`
            : <>Wake {fmtTime(v.wake)} · <strong>Stop {fmtTime(v.stop)}</strong></>}
        </p>
      </div>
      <Group>
        {v.timeline.map((i) => (
          <Item key={i.id}>
            <span className="sd-tl-time num">{i.allDay ? 'All day' : `${fmtTimeShort(i.start)}–${fmtTime(i.end)}`}</span>
            <div className="title">
              <div className="ellipsis">{i.title}</div>
              {(i.calendarName || i.source === 'fixed') && <div className="sub">{i.calendarName ?? 'Fixed block'}</div>}
            </div>
          </Item>
        ))}
        {!v.timeline.length && <Empty>Nothing on the calendar.</Empty>}
      </Group>
    </>
  );
}

// ------------------------------------------------------------------ 5. deadlines in the next 72 hours
const KIND = { due: 'Due', deadline: 'Deadline', milestone: 'Milestone' } as const;
const AUTO: Record<Auto, string> = { 'must-do': 'In your must-dos', carried: 'Carried', triaged: 'Triaged', homework: 'Homework lane' };
const soft = (x: string) => (['Today', 'Tomorrow', 'Yesterday'].includes(x) ? x.toLowerCase() : x);
const whenLine = (r: DeadlineRow) => `${r.where} · ${KIND[r.dateKind]} ${soft(relDay(r.date))}${r.time ? ` at ${fmtTime(`${r.date}T${r.time}:00`)}` : ''}${r.recurring ? ' · repeats' : ''}`;

function DeadlinesStep({ s, d, set, ev }: P) {
  const rows: DeadlineRow[] = ev?.deadlines ?? s.deadlines;
  // Worked out here from this shutdown's answers, so a task carried or picked a moment ago is never asked about again.
  const cov = coverage(buildPayload(d, s));
  const decide = (key: string, p: DDecision | null) => set((x) => {
    const decisions = { ...x.decisions };
    if (p) decisions[key] = p; else delete decisions[key];
    return { ...x, decisions };
  });
  if (!rows.length) return <Empty>Nothing is due in the next 72 hours.</Empty>;
  const open = rows.filter((r) => !cov.auto(r));
  const planned = rows.filter((r) => cov.auto(r));
  return (
    <>
      {open.length > 0 ? (
        <div className="stack">
          {open.some((r) => !d.decisions[r.key]) && <p className="sd-sub">Covered means you know when and how it gets done.</p>}
          {open.map((r) => {
            const dec = d.decisions[r.key];
            const status = dec?.status ?? '';
            return (
              <Group pad className="sd-card" key={r.key}>
                <div className="row between">
                  <div className="grow">
                    <div className="sd-card-title">{r.title}</div>
                    <div className="sd-sub">{whenLine(r)}</div>
                  </div>
                  {r.date < s.date && <Tag tone="amber">Overdue</Tag>}
                </div>
                <div className="sd-controls">
                  <Segmented<string> label={`Plan for ${r.title}`} value={status}
                    options={[{ value: 'covered', label: 'Covered' }, ...(r.taskId ? [{ value: 'moved', label: 'Move' }] : []), { value: 'risk', label: 'Accept the Risk' }]}
                    onChange={(v) => decide(r.key, v === 'covered' ? { key: r.key, status: 'covered' } : v === 'moved' ? { key: r.key, status: 'moved', date: dec?.date ?? s.planDate, time: dec?.time } : { key: r.key, status: 'risk', reason: dec?.reason ?? '' })} />
                  {status === 'moved' && <Input type="date" aria-label="New date" min={s.date} value={dec?.date ?? ''} onChange={(e) => decide(r.key, { ...dec!, date: e.target.value })} />}
                  {status === 'moved' && <Input type="time" aria-label="New time (optional)" value={dec?.time ?? ''} onChange={(e) => decide(r.key, { ...dec!, time: e.target.value || undefined })} />}
                  {status === 'risk' && <Input className="wide" aria-label="Reason" placeholder="Why is it okay to leave this?" value={dec?.reason ?? ''} onChange={(e) => decide(r.key, { ...dec!, reason: e.target.value })} />}
                </div>
              </Group>
            );
          })}
        </div>
      ) : (
        <Empty>Everything due in the next 72 hours is already planned.</Empty>
      )}
      {planned.length > 0 && (
        <Disclosure title="Already planned" count={planned.length}>
          <Group>
            {planned.map((r) => (
              <Item key={r.key}>
                <div className="title"><div>{r.title}</div><div className="sub">{whenLine(r)}</div></div>
                <Tag tone="green">{AUTO[cov.auto(r)!]}</Tag>
              </Item>
            ))}
          </Group>
        </Disclosure>
      )}
    </>
  );
}

// ------------------------------------------------------------------ 6. phone, 7. complete, and any step added in Settings
function PhoneStep({ d, set }: P) {
  // Confirming is this step's answer, so it also moves on: one click, not confirm and then Continue.
  return (
    <Button className="sd-phone" size="large" variant={d.phoneOut ? 'default' : 'primary'} icon={d.phoneOut ? 'Check' : 'Smartphone'}
      onClick={() => set((x) => (x.phoneOut ? { ...x, phoneOut: false } : { ...x, phoneOut: true, step: x.step + 1 }))}>
      {d.phoneOut ? 'Phone Is Going Out' : 'Confirm Phone Is Going Out'}
    </Button>
  );
}

/** The last step, before anything is saved: what Shutdown Complete is about to do, in the words of each change. */
function CompleteStep({ s, d, ev, goTo, steps }: P & { goTo: (i: number) => void; steps: RitualStep[] }) {
  const p = buildPayload(d, s);
  const day = dayWord(s);
  const must = mustDoTotal(d, s);
  const moved = (ev?.deadlines ?? []).filter((r) => r.status === 'moved').length;
  const decided = (k: Exclude<Decision, ''>) => p.triage.filter((t) => t.decision === k).length;
  const lines = [
    p.items.length > 0 && `Add ${plural(p.items.length, 'task')} to Todoist`,
    p.carry.length > 0 && `Carry ${plural(p.carry.length, 'task')} to ${day}`,
    moved > 0 && `Move ${plural(moved, 'task')} to a new date`,
    decided('first') > 0 && `Do ${plural(decided('first'), 'task')} first ${day}`,
    decided('slot') > 0 && `Give ${plural(decided('slot'), 'task')} a fixed slot ${day}`,
    decided('delegate') > 0 && `Delegate ${plural(decided('delegate'), 'task')}`,
    decided('drop') > 0 && `Drop ${plural(decided('drop'), 'task')}`,
    must > 0 ? `Set ${plural(must, 'must-do')} for ${day}` : `No must-dos for ${day}`,
  ].filter((x): x is string => !!x);
  const risks = (ev?.deadlines ?? []).filter((r) => r.status === 'risk');
  const open = (ev?.problems ?? []);
  return (
    <>
      <div>
        <Group>{lines.map((l) => <Item key={l}><div className="title">{l}</div></Item>)}</Group>
        <p className="sd-sub sd-after">Lights-out at {fmtTime(s.lightsOut)}.</p>
      </div>
      {risks.length > 0 && (
        <Section title="Accepted risks">
          <Group>{risks.map((r) => <Item key={r.key}><div className="title">{r.title}<div className="sub">{r.decision?.reason}</div></div></Item>)}</Group>
        </Section>
      )}
      {open.length > 0 && (
        <Banner tone="amber" icon="TriangleAlert">
          <strong>{open[0].message}</strong>
          {(() => { const at = steps.findIndex((x) => x.id === open[0].step); return at >= 0 ? <> <Button variant="plain" onClick={() => goTo(at)}>Go to That Step</Button></> : null; })()}
        </Banner>
      )}
    </>
  );
}

function GenericStep() {
  return <p className="sd-sub">Do this one, then continue.</p>;
}

// ------------------------------------------------------------------ done: only once the server has logged it
type Finished = ShutdownSummary & { completedAt: string };

function Done({ s, at, summary }: { s: ShutdownState; at: string; summary: ShutdownSummary | null }) {
  const [, navigate] = useLocation();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); }, []);
  const day = dayWord(s);
  const lines = summary ? [
    summary.created > 0 && `Added ${plural(summary.created, 'task')} to Todoist`,
    summary.carried > 0 && `Carried ${plural(summary.carried, 'task')} to ${day}`,
    summary.moved > 0 && `Moved ${plural(summary.moved, 'task')} to a new date`,
    summary.triaged > 0 && `Triaged ${plural(summary.triaged, 'task')}`,
    summary.mustDos > 0 ? `${plural(summary.mustDos, 'must-do')} for ${day}` : `No must-dos for ${day}`,
    summary.risks?.length > 0 && `Accepted the risk on ${plural(summary.risks.length, 'deadline')}`,
  ].filter((x): x is string => !!x) : [];
  return (
    <Page title="Shutdown" width="narrow">
      <div className="sd-flow">
        <h2 className="sd-title" ref={head} tabIndex={-1}>Shutdown complete</h2>
        <p className="sd-lede">Logged at {fmtTime(at)}. Lights-out is at {fmtTime(s.lightsOut)}.</p>
        {lines.length > 0 && <div className="sd-body"><Group>{lines.map((l) => <Item key={l}><div className="title">{l}</div></Item>)}</Group></div>}
        <div className="sd-foot"><span className="msg" /><Button variant="primary" size="large" onClick={() => navigate('/')}>Done</Button></div>
      </div>
    </Page>
  );
}

// ------------------------------------------------------------------ the flow
function Flow({ s }: { s: ShutdownState }) {
  const [, navigate] = useLocation();
  const [d, setDraft] = useState<Draft>(() => ({ ...emptyDraft(), mustDos: s.mustDosCurrent, ...((s.draft as Partial<Draft> | null) ?? {}) }));
  const [ev, setEv] = useState<Evaluation | null>(null);
  const steps = useMemo(() => resolveSteps(s.steps), [s.steps]);
  const set = (f: (d: Draft) => Draft) => setDraft(f);
  const i = Math.min(Math.max(d.step, 0), steps.length - 1);
  const step = steps[i];
  const last = i === steps.length - 1;

  useEffect(() => { api.post('/api/shutdown/start').catch(() => {}); }, []);

  const finish = useAction<ReturnType<typeof buildPayload>, Finished>('post', '/api/shutdown/finish');
  const done = finish.isSuccess ? finish.data : null;

  // Check the answers when they change (or the server's view does), not on every step change: moving
  // between steps used to push the check back, so a step could briefly show a stale answer.
  const payload = useMemo(() => buildPayload(d, s), [d, s]);
  const checkKey = `${s.now}|${JSON.stringify(payload)}`;
  useEffect(() => {
    const t = setTimeout(() => { api.post<Evaluation>('/api/shutdown/check', payload).then(setEv).catch(() => {}); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkKey]);
  useEffect(() => {
    if (done) return;
    const t = setTimeout(() => { api.put('/api/shutdown/draft', d).catch(() => {}); }, 300);
    return () => clearTimeout(t);
  }, [d, done]);

  const goTo = (n: number) => set((x) => ({ ...x, step: n, items: steps[i].id === 'dump' && n > i ? reconcile(x.dump, x.items) : x.items }));
  const blocking = last ? (ev?.problems ?? []) : (ev?.problems ?? []).filter((p) => p.step === step.id);
  const checking = last && !ev;
  const next = () => {
    if (done) return navigate('/');
    if (blocking.length || checking || finish.isPending) return;
    if (last) finish.mutate(payload); else goTo(i + 1);
  };
  const leave = () => { if (!done) api.put('/api/shutdown/draft', d).catch(() => {}); navigate('/'); };

  const nextRef = useRef(next); nextRef.current = next;
  const leaveRef = useRef(leave); leaveRef.current = leave;
  useHotkey('Mod+Enter', () => nextRef.current(), []);
  useHotkey('Escape', () => { if (!document.querySelector('[role="dialog"]')) leaveRef.current(); }, []);

  if (done) return <Done s={s} at={done.completedAt} summary={done} />;

  const stepNo = (id: string) => steps.findIndex((x) => x.id === id) + 1;
  const p: P = { s, d, set, ev, stepNo };
  const body: Record<string, ReactNode> = {
    dump: <DumpStep {...p} />,
    actions: <ActionsStep {...p} />,
    'must-dos': <MustDosStep {...p} />,
    tomorrow: <TomorrowStep {...p} />,
    deadlines: <DeadlinesStep {...p} />,
    phone: <PhoneStep {...p} />,
    complete: <CompleteStep {...p} goTo={goTo} steps={steps} />,
  };
  const content = body[step.id] ?? <GenericStep />;
  // The last step always logs the shutdown; if it's a custom step, the summary comes with it.
  const showSummary = last && step.id !== 'complete';
  const lede = LEDE[step.id] ?? step.why;
  // Several fields still empty: say how many are left rather than naming only the first.
  const unnamed = blocking.filter((x) => x.code === 'item_next_action' || x.code === 'carry_next_action').length;
  const message = finish.error ? finish.error.message
    : unnamed > 1 && step.id === 'actions' ? `${unnamed} items still need a next action.`
    : blocking[0]?.message ?? '';
  // Picking no must-dos is allowed; the button says so instead of passing over it.
  const choices = mustDoChoices(d, s);
  const noMustDos = step.id === 'must-dos' && (choices.items.length + choices.tasks.length) > 0 && mustDoTotal(d, s) === 0;

  return (
    <Page title="Shutdown" width="narrow" actions={<Button variant="plain" kbd="Esc" onClick={leave}>Finish Later</Button>}>
      <div className="sd-flow">
        <div className="sd-eyebrow">
          <span className="num">Step {i + 1} of {steps.length}</span>
          <span className="sd-dots" aria-hidden="true">{steps.map((x, k) => <i key={x.id} data-done={k < i} data-cur={k === i} />)}</span>
        </div>
        <h2 className="sd-title">{step.label}</h2>
        {(lede || step.why) && <p className="sd-lede">{lede}{step.why && <InfoTip label="Why this step?"><Why source={step.source}>{step.why}</Why></InfoTip>}</p>}
        <div className="sd-body">
          {content}
          {showSummary && <CompleteStep {...p} goTo={goTo} steps={steps} />}
        </div>
        <div className="sd-foot">
          <Button disabled={i === 0} onClick={() => goTo(i - 1)}>Back</Button>
          <span className="msg" role="status">{message}</span>
          <Button variant="primary" size="large" kbd="⌘↩" disabled={blocking.length > 0 || checking || finish.isPending} onClick={next}>
            {last ? (finish.isPending ? 'Logging…' : 'Shutdown Complete') : noMustDos ? 'Continue Without Must-Dos' : 'Continue'}
          </Button>
        </div>
      </div>
    </Page>
  );
}

function ShutdownPage() {
  const q = useApi<ShutdownState>('/api/shutdown/state');
  const s = q.data;
  if (!s) return <Page title="Shutdown" width="narrow"><Empty>Loading…</Empty></Page>;
  if (s.completedAt) return <Done s={s} at={s.completedAt} summary={s.summary} />;
  return <Flow s={s} />;
}

// ------------------------------------------------------------------ evening widgets
function Countdown() {
  const day = useDay();
  const now = useNow(15_000);
  const a = day.data?.anchors;
  if (!a) return null;
  const min = Math.ceil((dt(a.lightsOut).toMillis() - now) / 60_000);
  return (
    <section className="sky" data-sky="dusk" aria-label="Until lights-out">
      <div className="sky-count num">{min > 0 ? <HoursMinutes min={min} /> : 'Lights-out'}</div>
      <div className="sky-label">{min > 0 ? `until lights-out at ${fmtTime(a.lightsOut)}` : `Lights-out was at ${fmtTime(a.lightsOut)}`}</div>
      {min > 0 && <p className="sky-note">30–60 minutes of something that produces nothing.</p>}
    </section>
  );
}

function Prompt() {
  const day = useDay();
  const [, navigate] = useLocation();
  if (!day.data || day.data.shutdownAt) return null;
  return (
    <Section>
      <Group pad>
        <div className="sd-prompt">
          <div>
            <div className="sd-card-title">Shutdown isn’t logged yet</div>
            <p className="sd-sub">Write down what’s open so tonight can be rest.</p>
          </div>
          <Button variant="primary" size="large" icon="Moon" onClick={() => navigate('/shutdown')}>Start Shutdown · about 10 minutes</Button>
        </div>
      </Group>
    </Section>
  );
}

/** Today's last step. Waits quietly until the wrap-up window, then asks. */
function ShutdownStep() {
  const d = useDay().data;
  const st = useSettings<{ wrapUpMin: number; startMin: number }>('shutdown').data;
  const [, navigate] = useLocation();
  if (!d) return null;
  const go = () => navigate('/shutdown');
  if (d.shutdownAt) return <Step icon="Moon" title="Shut Down" state="done" status={`Done at ${fmtTime(d.shutdownAt)}`} onClick={go} />;
  const soon = d.minutesToStop <= (st?.wrapUpMin ?? 30);
  return <Step icon="Moon" title="Shut Down" state={soon ? 'todo' : 'later'} status={soon ? `Your stop is in ${Math.max(0, d.minutesToStop)} min` : `Around ${fmtTime(dt(d.anchors.effectiveStop).minus({ minutes: st?.startMin ?? 10 }).toISO()!)}`} cta={soon ? 'Start Shutdown' : 'Start Early'} onClick={go} />;
}

export default defineWebModule({
  id: 'shutdown',
  routes: [{ path: '/shutdown', component: ShutdownPage }],
  widgets: { step: ShutdownStep, countdown: Countdown, prompt: Prompt },
});
