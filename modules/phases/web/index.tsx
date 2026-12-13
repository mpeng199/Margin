import './phases.css';
import { defineWebModule } from '@web/lib/module';
import { useApi } from '@web/lib/query';
import { InfoTip } from '@web/ui';
import type { Phase, PhaseInfo } from '../manifest';

const PHASE_NAMES: Record<Phase, string> = { stabilize: 'Stabilize', recover: 'Recover', rebuild: 'Rebuild' };

/** "Stabilize · week 1 of 2" beside the date; the phase's rules sit behind ⓘ. */
function PhaseChip() {
  const { data: p } = useApi<PhaseInfo>('/api/phases/current');
  if (!p) return null;
  const of = p.phaseWeeks && p.week <= p.phaseWeeks ? ` of ${p.phaseWeeks}` : '';
  return (
    <span className="phase-chip">
      <strong>{PHASE_NAMES[p.phase]}</strong> · week {p.week}{of}
      <InfoTip label={`${PHASE_NAMES[p.phase]} rules`}>
        <ul className="phase-rules">{p.rules.map((r) => <li key={r}>{r}</li>)}</ul>
        {p.holdReason && <p>{p.holdReason}</p>}
      </InfoTip>
    </span>
  );
}

export default defineWebModule({
  id: 'phases',
  widgets: { phase: PhaseChip },
});
