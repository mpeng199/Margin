/**
 * A project's status at the top of its page. The chip opens a menu of statuses, each with what it means.
 * Core applies at once; Maintain, Pause and Drop open a sheet for what they need (a maintenance line, a restart
 * date, a yes); a proposed project activates through "yes requires a no". The menu follows the server's rules:
 * the work-in-progress limit, the add-back gate (recovery phase and rule locks), school staying Core or Maintain.
 */
import { useState } from 'react';
import { useLocation } from 'wouter';
import { api } from '@web/lib/api';
import { useApi, queryClient } from '@web/lib/query';
import { fmtDay, todayISO } from '@web/lib/format';
import { addDays } from '@core/time';
import { Button, Sheet, Field, Input, Icon, toast } from '@web/ui';
import { statusGloss, type PickStatus } from '../model';
import { StatusMenu } from './StatusPicker';
import { ActivateSheet } from './views/Activate';
import { ErrorLine, MaintenanceFields, STATUS_LABEL, emptyMaintenance, useSend, type Maintenance, type Project, type Summary } from './shared';

const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
type Asks = 'maintain' | 'pause' | 'drop';

/** The chip, what the status means, and the sheet a change opens. Renders the chip inline; pass `sheets` where overlays belong. */
export function useProjectStatus(p: Project | undefined) {
  const [, navigate] = useLocation();
  const sum = useApi<Summary>('/api/projects/summary');
  const [asking, setAsking] = useState<Asks | null>(null);
  const [activating, setActivating] = useState<'core' | 'maintain' | null>(null);
  if (!p) return { control: null, sheets: null };

  const s = sum.data;
  const limit = s?.wip.limit ?? 2;
  const proposed = p.status === 'proposed';
  const addsBack = proposed || p.status === 'pause' || p.status === 'drop';
  const gate = addsBack && s && !s.canAdd.allowed ? s.canAdd.reason ?? 'Adding projects back is locked right now.' : null;
  const core = (s?.projects ?? []).filter((x) => s!.wip.activeIds.includes(x.id) && x.id !== p.id);
  const full = !p.isSchool && !proposed && p.status !== 'core' && core.length >= limit;
  const blocked: Partial<Record<PickStatus, string | true>> = gate
    ? { core: true, maintain: true }
    : full ? { core: `${andList(core.map((x) => x.name))} ${core.length === 1 ? 'is' : 'are'} already Core.` } : {};
  const options: PickStatus[] = proposed || p.isSchool ? ['core', 'maintain'] : ['core', 'maintain', 'pause', 'drop'];
  const note = gate ? <><Icon name="Lock" size={12} /><span>{gate}</span></>
    : proposed ? 'Yes requires a no: starting this means pausing or dropping something of equal size.'
      : p.isSchool ? 'School stays Core or Maintain.' : null;
  const meaning = proposed ? null
    : p.status === 'pause' && p.restartDate ? `Nothing until the date you pick: ${fmtDay(p.restartDate)}.`
      : statusGloss(p.status, limit);

  const pick = async (to: PickStatus) => {
    if (proposed) { setActivating(to === 'maintain' ? 'maintain' : 'core'); return; }
    if (to !== 'core') { setAsking(to); return; }
    try {
      const out = await api.post<Project & { changeSetId?: string }>(`/api/projects/${p.id}/status`, { status: 'core', reason: `Changed from ${STATUS_LABEL[p.status]}` });
      void queryClient.invalidateQueries();
      if (out.changeSetId) navigate(`/changes/${out.changeSetId}`);
      else toast(`${p.name} is Core.`);
    } catch (e: any) { toast(e?.message ?? 'The status didn’t change. Try again.'); }
  };

  return {
    control: (
      <>
        <StatusMenu value={p.status} options={options} onPick={(to) => void pick(to)} label="Status" wipLimit={limit} blocked={blocked}
          more={proposed ? ['core', 'maintain'] : ['maintain', 'pause', 'drop']} note={note} />
        {meaning && <span className="pj-status-desc">{meaning}</span>}
      </>
    ),
    sheets: (
      <>
        {asking && <StatusSheet key={asking} p={p} to={asking} onClose={() => setAsking(null)} />}
        <ActivateSheet project={activating ? p : null} target={activating ?? undefined} wipLimit={limit} tradeoffs={s?.tradeoffs ?? []} onClose={() => setActivating(null)} />
      </>
    ),
  };
}

/** What Maintain, Pause and Drop need before anything changes. */
function StatusSheet({ p, to, onClose }: { p: Project; to: Asks; onClose: () => void }) {
  const [, navigate] = useLocation();
  const { busy, error, run } = useSend();
  const [restart, setRestart] = useState(p.restartDate ?? addDays(todayISO(), 28));
  const [mt, setMt] = useState<Maintenance>(emptyMaintenance(p.maintenance));
  const [archiveTd, setArchiveTd] = useState(false);
  const submit = async () => {
    const body: Record<string, unknown> = { status: to, reason: `Changed from ${STATUS_LABEL[p.status]}` };
    if (to === 'pause') body.restartDate = restart;
    if (to === 'maintain') body.maintenance = mt;
    if (to === 'drop' && p.todoist?.type === 'project') body.archiveTodoistProject = archiveTd;
    const out = await run(() => api.post<Project & { changeSetId?: string }>(`/api/projects/${p.id}/status`, body));
    if (!out) return;
    onClose();
    if (out.changeSetId) navigate(`/changes/${out.changeSetId}`);
  };
  const title = to === 'maintain' ? `Maintain ${p.name}` : to === 'pause' ? `Pause ${p.name}` : `Drop ${p.name}`;
  const action = to === 'maintain' ? 'Set to Maintain' : to === 'pause' ? 'Pause Project' : 'Drop Project';
  return (
    <Sheet open onClose={onClose} title={title} subtitle={statusGloss(to)}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={submit}>{action}</Button></>}>
      <div className="stack">
        {to === 'maintain' && <MaintenanceFields value={mt} onChange={setMt} />}
        {to === 'pause' && (
          <Field label="Restart date" hint="Hidden from Today and planning until then. Margin asks whether to bring it back; it never resumes on its own.">
            <Input type="date" min={addDays(todayISO(), 1)} value={restart} onChange={(e) => setRestart(e.target.value)} />
          </Field>
        )}
        {to === 'drop' && (
          <>
            <p className="small">Dropping archives this tab and keeps its data. Its open Todoist tasks are closed out through a change set, which opens for your review. Nothing is deleted.</p>
            {p.todoist?.type === 'project' && (
              <label className="row small"><input type="checkbox" checked={archiveTd} onChange={(e) => setArchiveTd(e.target.checked)} /> Also archive the linked Todoist project (kept, not deleted)</label>
            )}
          </>
        )}
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}
