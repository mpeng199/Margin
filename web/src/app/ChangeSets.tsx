import './changesets.css';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { DateTime } from 'luxon';
import { Page } from './Page';
import { useNav, isAt } from './nav';
import { Section, Group, Item, Button, Empty, Tag, Icon, Input } from '../ui';
import { useApi, queryClient } from '../lib/query';
import { api } from '../lib/api';
import { toast } from '../ui/toast';
import { ZONE, dt, fmtDay, fmtTime, serverNow } from '../lib/format';
import type { ChangeSet, Change } from '@core/changesets';

type Kind = { kind: string; label: string; editable: string[] };

const SOURCE: Record<string, string> = {
  claude: 'Claude', review: 'Weekly review', bulk: 'Bulk edit', onboarding: 'Onboarding', shutdown: 'Shutdown', user: 'You', mcp: 'Claude (MCP)',
};

// ---------------------------------------------------------------- where Back goes
// Review is a detour: you arrive from Ask, the plan, the weekly review or a project, and Back, Apply and Discard
// return you there. Wouter announces every navigation on window, so this keeps the page before the current one
// and the last page outside review. A set opened from the list goes back to the list.
const here = () => location.pathname + location.search;
const inReview = (path: string) => /^\/changes(\/|\?|$)/.test(path);
const isList = (path: string) => path.split('?')[0] === '/changes';
let current = typeof location === 'undefined' ? '/' : here();
let previous = '';
let origin = '';
if (typeof window !== 'undefined') {
  for (const ev of ['pushState', 'replaceState', 'popstate']) {
    window.addEventListener(ev, () => {
      const next = here();
      if (next === current) return;
      if (inReview(next) && !inReview(current)) origin = current;
      previous = current;
      current = next;
    });
  }
}
const backFrom = (path: string) => (isList(path) ? origin || '/today' : isList(previous) ? '/changes' : origin || '/changes');

function BackLink({ to }: { to: string }) {
  const nav = useNav();
  const path = to.split('?')[0];
  const label = isList(path) ? 'All Changes' : path === '/' ? 'Today' : isAt(path, '/settings') ? 'Settings' : nav.find((n) => isAt(path, n.path))?.label;
  return <Link href={to} className="btn plain cs-back"><Icon name="ChevronLeft" size={15} />{label ? `Back to ${label}` : 'Back'}</Link>;
}

// ---------------------------------------------------------------- the list
export function ChangeSetsPage() {
  const pending = useApi<ChangeSet[]>('/api/changesets?status=pending');
  const all = useApi<ChangeSet[]>('/api/changesets');
  const history = (all.data ?? []).filter((s) => s.status !== 'pending').slice(0, 20);
  return (
    <Page title="Review changes" subtitle="Nothing reaches Todoist or Google Calendar until you apply it." width="narrow" actions={<BackLink to={backFrom('/changes')} />}>
      <Section title="Waiting for you">
        <Group>
          {pending.data && (pending.data.length ? pending.data.map((s) => <SetRow key={s.id} s={s} />) : <Empty>Nothing to review.</Empty>)}
        </Group>
      </Section>
      {history.length > 0 && (
        <Section title="Recent">
          <Group>{history.map((s) => <SetRow key={s.id} s={s} />)}</Group>
        </Section>
      )}
    </Page>
  );
}

const SET_STATUS: Record<string, string> = { applied: 'Applied', discarded: 'Discarded', failed: 'Didn’t apply' };
const ago = (iso: string) => dt(iso).toRelative({ base: DateTime.fromMillis(serverNow(), { zone: ZONE }) }) ?? '';

function SetRow({ s }: { s: ChangeSet }) {
  const n = s.changes.length;
  const applied = s.changes.filter((c) => c.status === 'applied').length;
  return (
    <Link href={`/changes/${s.id}`} className="item clickable cs-set">
      <Icon name={s.source === 'claude' || s.source === 'mcp' ? 'Sparkles' : 'ListChecks'} />
      <div className="title">
        <div className="ellipsis">{s.title}</div>
        <div className="sub">{SOURCE[s.source] ?? s.source} · {ago(s.createdAt)} · {n} change{n === 1 ? '' : 's'}</div>
      </div>
      {s.status === 'pending'
        ? <Tag tone="accent">Review</Tag>
        : <Tag tone={s.status === 'applied' ? 'green' : s.status === 'discarded' ? undefined : 'amber'}>{s.status === 'partial' ? `${applied} of ${n} applied` : SET_STATUS[s.status] ?? s.status}</Tag>}
      <Icon name="ChevronRight" size={14} className="faint" />
    </Link>
  );
}

// ---------------------------------------------------------------- one set
export function ChangeSetPage({ id }: { id: string }) {
  const q = useApi<ChangeSet>(`/api/changesets/${id}`);
  const kinds = useApi<Kind[]>('/api/changesets/kinds');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, navigate] = useLocation();
  const s = q.data;
  useEffect(() => {
    if (s) setSelected(new Set(s.changes.filter((c) => c.status === 'pending').map((c) => c.id)));
    setEditing(null);
  }, [s?.id, s?.status]);
  const back = backFrom(`/changes/${id}`);
  if (!s) {
    return (
      <Page title="Review changes" width="narrow" actions={<BackLink to={back} />}>
        {q.isError ? <Empty>These changes aren’t here anymore.</Empty> : <div />}
      </Page>
    );
  }

  const open = s.changes.filter((c) => c.status === 'pending');
  const pending = s.status === 'pending' && open.length > 0;
  const chosen = open.filter((c) => selected.has(c.id));
  const all = chosen.length === open.length;
  const skip = open.length - chosen.length;
  const applyLabel = open.length > 1 && all ? 'Apply All' : chosen.length && !all ? `Apply ${chosen.length} Selected` : 'Apply';
  const toggle = (cid: string) => setSelected((x) => { const n = new Set(x); n.has(cid) ? n.delete(cid) : n.add(cid); return n; });

  const apply = async () => {
    setBusy(true);
    try {
      const out = await api.post<ChangeSet>(`/api/changesets/${id}/apply`, all ? {} : { changeIds: chosen.map((c) => c.id) });
      void queryClient.invalidateQueries();
      const ok = out.changes.filter((c) => c.status === 'applied').length;
      const failed = out.changes.filter((c) => c.status === 'failed').length;
      if (failed) { // stay, so the reasons under each change can be read
        toast(ok ? `Applied ${ok}. ${failed} didn’t apply; the reason is under each one.` : `Nothing was applied. The reason is under each change.`);
        return;
      }
      toast(`Applied ${ok} change${ok === 1 ? '' : 's'}.`);
      // A change can propose more (pausing a project hides its tasks): review those next, then go back.
      const next = out.changes.map((c) => c.result?.changeSetId).find((x): x is string => typeof x === 'string');
      navigate(next ? `/changes/${next}` : back);
    } catch (e: any) {
      toast(e?.message ?? 'Those changes didn’t go through. Try again.');
    } finally { setBusy(false); }
  };
  const discard = async () => {
    setBusy(true);
    try {
      await api.post(`/api/changesets/${id}/discard`);
      toast('Discarded. Nothing was changed.');
      void queryClient.invalidateQueries();
      navigate(back);
    } catch (e: any) {
      toast(e?.message ?? 'That didn’t go through. Try again.');
    } finally { setBusy(false); }
  };

  return (
    <Page title={s.title} width="narrow" actions={<BackLink to={back} />}>
      {s.summary && <div className="group pad md selectable cs-summary">{s.summary}</div>}
      <Section title={`${s.changes.length} change${s.changes.length === 1 ? '' : 's'}`} end={pending && open.length > 1 && (
        <button type="button" className="btn plain" disabled={!!editing} onClick={() => setSelected(all ? new Set() : new Set(open.map((c) => c.id)))}>
          {all ? 'Select None' : 'Select All'}
        </button>
      )}>
        <Group>
          {s.changes.map((c) => {
            const kind = kinds.data?.find((k) => k.kind === c.kind);
            return (
              <ChangeRow key={c.id} c={c} setId={id} kind={kind} pending={pending && c.status === 'pending'} checked={selected.has(c.id)} onToggle={() => toggle(c.id)}
                editing={editing === c.id} locked={!!editing && editing !== c.id} onEdit={(on) => setEditing(on ? c.id : null)} />
            );
          })}
        </Group>
      </Section>
      {pending && (
        <div className="cs-actions">
          <Button onClick={discard} disabled={busy || !!editing}>Discard All</Button>
          <div className="cs-apply">
            {chosen.length > 0 && skip > 0 && <span className="small muted">{skip === 1 ? 'The one you didn’t select will be skipped.' : `The ${skip} you didn’t select will be skipped.`}</span>}
            <Button variant="primary" onClick={apply} disabled={busy || !chosen.length || !!editing}>{applyLabel}</Button>
          </div>
        </div>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- one change: before → after
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
/** Bookkeeping the person never sees elsewhere: ids, "_" fields, and Margin's event markers. */
const HIDDEN = /^_|^id$|Id$|_id$|^margin[A-Z]/;

interface DiffRow { key: string; before: unknown; after: unknown; nested: boolean }
/** Payload fields to show. A `patch` (task notes, project fields) is shown field by field against the snapshot. */
function diffRows(c: Change): DiffRow[] {
  const out: DiffRow[] = [];
  const add = (key: string, after: unknown, nested: boolean) => { if (!HIDDEN.test(key)) out.push({ key, before: c.before?.[key], after, nested }); };
  for (const [k, v] of Object.entries(c.payload)) {
    if (k === 'patch' && v && typeof v === 'object' && !Array.isArray(v)) for (const [pk, pv] of Object.entries(v)) add(pk, pv, true);
    else add(k, v, false);
  }
  return out;
}

function ChangeRow({ c, setId, kind, pending, checked, onToggle, editing, locked, onEdit }: {
  c: Change; setId: string; kind?: Kind; pending: boolean; checked: boolean; onToggle: () => void; editing: boolean; locked: boolean; onEdit: (on: boolean) => void;
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const editable = kind?.editable ?? [];
  const save = async () => {
    try {
      if (Object.keys(draft).length) await api.patch(`/api/changesets/${setId}/changes/${c.id}`, draft);
      setDraft({});
      onEdit(false);
      void queryClient.invalidateQueries();
    } catch (e: any) { toast(e?.message ?? 'That edit didn’t save. Try again.'); }
  };
  const cancel = () => { setDraft({}); onEdit(false); };
  return (
    <Item className="change-row">
      {pending ? <input type="checkbox" className="cs-check" checked={checked} onChange={onToggle} aria-label={`Include: ${c.title}`} /> : <StatusIcon status={c.status} />}
      <div className="title">
        <div>{c.title}</div>
        <div className="sub">{kind?.label ?? c.kind}</div>
        <dl className="diff selectable">
          {diffRows(c).map((r) => {
            const edit = editing && !r.nested && editable.includes(r.key);
            if (!edit && r.before === undefined && r.after == null) return null; // nothing before, nothing after
            if (!edit && r.before !== undefined && fmt(r.key, r.before) === fmt(r.key, r.after)) return null;
            return [
              <dt key={`${r.key}:label`}>{humanize(r.key)}</dt>,
              <dd key={r.key}>{edit ? <Editor name={r.key} value={r.after} onChange={(v) => setDraft((d) => ({ ...d, [r.key]: v }))} /> : <Diff k={r.key} before={r.before} after={r.after} />}</dd>,
            ];
          })}
        </dl>
        {c.error && <div className="small cs-error">{c.error}</div>}
      </div>
      {pending && editable.length > 0 && (editing
        ? <div className="cs-edit"><Button onClick={cancel}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></div>
        : <Button variant="plain" disabled={locked} onClick={() => onEdit(true)} aria-label={`Edit: ${c.title}`}>Edit</Button>)}
    </Item>
  );
}

function Diff({ k, before, after }: { k: string; before: unknown; after: unknown }) {
  const was = before !== undefined && before !== null;
  return (
    <>
      {was && <><del><span className="sr-only">was </span>{fmt(k, before)}</del><span className="cs-arrow" aria-hidden="true">→</span></>}
      <ins>{was && <span className="sr-only">now </span>}{fmt(k, after)}</ins>
    </>
  );
}

/** Edits keep the stored format: a date stays YYYY-MM-DD, a time stays an ISO moment in your zone. */
function Editor({ name, value, onChange }: { name: string; value: unknown; onChange: (v: unknown) => void }) {
  const label = humanize(name);
  if (typeof value === 'string' && DATE.test(value)) {
    return <Input type="date" aria-label={label} defaultValue={value} onChange={(e) => { if (e.target.value) onChange(e.target.value); }} />;
  }
  if (typeof value === 'string' && DATETIME.test(value)) {
    return <Input type="datetime-local" aria-label={label} defaultValue={dt(value).toFormat("yyyy-MM-dd'T'HH:mm")}
      onChange={(e) => { const d = DateTime.fromISO(e.target.value, { zone: ZONE }); if (d.isValid) onChange(d.toISO({ suppressMilliseconds: true })); }} />;
  }
  if (typeof value === 'number') return <Input type="number" aria-label={label} defaultValue={String(value)} onChange={(e) => onChange(Number(e.target.value))} />;
  if (typeof value === 'boolean') return <input type="checkbox" aria-label={label} defaultChecked={value} onChange={(e) => onChange(e.target.checked)} />;
  return <Input aria-label={label} defaultValue={value == null ? '' : String(value)} onChange={(e) => onChange(e.target.value)} />;
}

const STATUS: Record<string, [string, string, string]> = {
  applied: ['CircleCheck', 'var(--green)', 'Applied'],
  failed: ['CircleAlert', 'var(--amber)', 'Didn’t apply'],
  skipped: ['CircleMinus', 'var(--ink-2)', 'Skipped'],
  pending: ['Circle', 'var(--ink-2)', 'Not applied'],
};
function StatusIcon({ status }: { status: string }) {
  const [icon, color, label] = STATUS[status] ?? STATUS.pending;
  return <span className="cs-status" style={{ color }} role="img" aria-label={label} title={label}><Icon name={icon} /></span>;
}

const LABELS: Record<string, string> = { dueString: 'Due', mustDoDate: 'Must-do date' };
const humanize = (k: string) => LABELS[k] ?? k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').trim().toLowerCase().replace(/^./, (x) => x.toUpperCase());

/** Values as a person reads them: "Fri, Dec 11", "Fri, Dec 11 at 4:00 PM", "Yes". */
function fmt(k: string, v: unknown): string {
  if (v == null || v === '') return '—';
  if (typeof v === 'string') {
    if (DATE.test(v)) return fmtDay(v);
    if (DATETIME.test(v)) return dt(v).isValid ? `${fmtDay(dt(v).toISODate()!)} at ${fmtTime(v)}` : v;
    return k === 'status' ? v.charAt(0).toUpperCase() + v.slice(1) : v;
  }
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.length ? v.map((x) => fmt(k, x)).join(', ') : '—';
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>; // a Todoist due: its own words ("every Mon") beat the bare date
    if (typeof o.string === 'string' && o.string && !DATE.test(o.string) && !DATETIME.test(o.string)) return o.string;
    if (o.datetime) return fmt(k, o.datetime);
    if (o.date) return fmt(k, o.date);
    return JSON.stringify(v);
  }
  return String(v);
}
