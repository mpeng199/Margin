import { useEffect, useState } from 'react';
import { api } from '@web/lib/api';
import { useApi, useAction } from '@web/lib/query';
import { fmtDur, relDayLower, fmtDay } from '@web/lib/format';
import { Section, Group, Item, Button, Sheet, Field, Input, TextArea, Segmented, CapacityBar, Banner, Tag } from '@web/ui';
import { SEPARATIONS, type Separation } from '../../model';
import { ActivateSheet } from './Activate';
import { Links } from './Links';
import { ErrorLine, MaintenanceFields, emptyMaintenance, useSend, type Detail, type Maintenance, type Overview as Ov, type Project, type Summary } from '../shared';

const SEP_LABEL: Record<Separation, string> = { hidden: 'Hidden', milestones: 'Milestones and deadlines', everything: 'Everything' };
const SEP_NOTE: Record<Separation, string> = {
  hidden: 'Nothing from this project shows on Today or your main calendar except its work sessions and meetings.',
  milestones: 'Milestones and deadlines show on your main calendar. Phases and other all-day items stay here.',
  everything: 'Phases, milestones, deadlines and all-day items all show on your main calendar.',
};

/** A text field that saves when you leave it. */
function Inline({ label, value, onSave, multiline, placeholder }: { label: string; value: string; onSave: (v: string) => void; multiline?: boolean; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => { if (v.trim() !== value.trim()) onSave(v.trim()); };
  return (
    <Item>
      <div className="title">
        <div className="small muted">{label}</div>
        {multiline
          ? <TextArea className="bare pj-inline" rows={2} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} aria-label={label} />
          : <Input className="bare" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} aria-label={label} />}
      </div>
    </Item>
  );
}

function MaintenanceSheet({ p, onClose }: { p: Project; onClose: () => void }) {
  const { busy, error, run } = useSend();
  const [m, setM] = useState<Maintenance>(emptyMaintenance(p.maintenance));
  return (
    <Sheet open onClose={onClose} title="Maintenance Line" subtitle="The least this project gets each week while it is on Maintain."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={async () => { if (await run(() => api.patch(`/api/projects/${p.id}`, { maintenance: m }))) onClose(); }}>Save</Button></>}>
      <div className="stack"><MaintenanceFields value={m} onChange={setM} /><ErrorLine error={error} /></div>
    </Sheet>
  );
}

export function OverviewView({ id, project }: { id: string; project: Detail }) {
  const ov = useApi<Ov>(`/api/projects/${id}/overview`);
  const sum = useApi<Summary>('/api/projects/summary');
  const patch = useAction<Record<string, unknown>>('patch', `/api/projects/${id}`);
  const [sheet, setSheet] = useState<'maint' | 'activate' | null>(null);
  const o = ov.data;
  const p = project;
  const b = o?.budget;
  const save = (k: string) => (v: string) => patch.mutate({ [k]: v });
  return (
    <>
      {p.status === 'proposed' && (
        <div style={{ marginTop: 12 }}>
          <Banner tone="amber" icon="Scale" action={<Button variant="primary" onClick={() => setSheet('activate')}>Activate…</Button>} why="Yes requires a no: new work only replaces old work (Panagioti 2017).">
            This project is proposed. Activating it means pausing or dropping something of equal or larger size.
          </Banner>
        </div>
      )}
      <Section title="About">
        <Group>
          <Inline label="Purpose" value={p.purpose} multiline placeholder="Why this project exists, in a sentence" onSave={save('purpose')} />
          <Inline label="Current goal" value={p.goal} placeholder="What done looks like this term" onSave={save('goal')} />
          {(p.status === 'maintain' || p.maintenance) && (
            <Item>
              <div className="title"><div className="small muted">Maintenance line</div>
                {p.maintenance ? <>{p.maintenance.action}<div className="sub">Up to {fmtDur(p.maintenance.capMin)} a week. Told: {p.maintenance.told || 'nobody yet'}.</div></> : <span className="muted">Not set</span>}
              </div>
              <Button onClick={() => setSheet('maint')}>Edit…</Button>
            </Item>
          )}
          <Item>
            <div className="title"><div className="small muted">Next milestone</div>
              {o?.nextMilestone ? <>{o.nextMilestone.title}<div className="sub">{fmtDay(o.nextMilestone.date)}, {relDayLower(o.nextMilestone.date)}{o.nextMilestone.kind === 'deadline' ? ', deadline' : ''}</div></> : <span className="muted">None on the timeline</span>}
            </div>
            {o?.currentPhase && <Tag>{o.currentPhase.title}</Tag>}
          </Item>
        </Group>
      </Section>

      <Section title="This week" why="Time logged to this project against what you budgeted.">
        <Group pad>
          {b && b.budgetMin > 0 ? (
            <>
              <div className="row"><span className="grow num">{fmtDur(b.actualMin)} of {fmtDur(b.budgetMin)}</span>{b.over && <Tag tone="amber">Over budget</Tag>}</div>
              <div style={{ margin: '8px 0 6px' }}><CapacityBar loadMin={b.actualMin} freeMin={b.budgetMin} /></div>
              <div className="small muted">Focus timer {fmtDur(b.focusMin)}. Calendar sessions {fmtDur(b.eventMin)}.</div>
            </>
          ) : <div className="small muted">No weekly budget yet. {b && b.actualMin > 0 ? `${fmtDur(b.actualMin)} logged this week.` : ''}</div>}
          <Field label="Weekly budget (minutes)"><Input type="number" min={0} step={15} defaultValue={p.weeklyBudgetMin || ''} key={p.weeklyBudgetMin} onBlur={(e) => { const n = Math.max(0, Math.round(Number(e.target.value) || 0)); if (n !== p.weeklyBudgetMin) patch.mutate({ weeklyBudgetMin: n }); }} /></Field>
        </Group>
      </Section>

      <Section title="Open loops">
        <Group>
          <Item><div className="title">Open tasks</div><span className="meta num">{o?.openLoops.openTasks ?? 0}</span></Item>
          <Item><div className="title">Overdue</div><span className="meta num">{o?.openLoops.overdue ?? 0}</span></Item>
          {(o?.openLoops.waiting ?? []).map((w) => (
            <Item key={w.id}><div className="title">Waiting on {w.who || 'someone'}<div className="sub">{w.what}</div></div><span className="meta">{w.due ? `due ${relDayLower(w.due)}` : `since ${relDayLower(w.since)}`}</span></Item>
          ))}
        </Group>
      </Section>

      {o && o.hotspots.length > 0 && (
        <Section title="Carry-over hotspots" why="Tasks that rolled over twice or more are usually too big, unclear, or not yours.">
          <Group>
            {o.hotspots.map((h) => (
              <Item key={h.id}><div className="title">{h.content}{h.nextAction && <div className="sub">Next action: {h.nextAction}</div>}</div><Tag tone="amber">Carried {h.carryCount}×</Tag></Item>
            ))}
          </Group>
        </Section>
      )}

      <Section title="Separation" why="Controls how much of this project reaches your main calendar and Today.">
        <Group pad>
          <Segmented label="Separation" value={p.separation} onChange={(v) => patch.mutate({ separation: v })} options={SEPARATIONS.map((s) => ({ value: s, label: SEP_LABEL[s] }))} />
          <p className="small muted" style={{ marginTop: 8 }}>{SEP_NOTE[p.separation]}</p>
        </Group>
      </Section>

      <Links p={p} />
      {sheet === 'maint' && <MaintenanceSheet p={p} onClose={() => setSheet(null)} />}
      <ActivateSheet project={sheet === 'activate' ? p : null} wipLimit={sum.data?.wip.limit} tradeoffs={sum.data?.tradeoffs ?? []} onClose={() => setSheet(null)} />
    </>
  );
}
