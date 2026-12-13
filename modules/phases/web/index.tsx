import './phases.css';
import { defineWebModule } from '@web/lib/module';
import { useApi } from '@web/lib/query';
import { Section, Group, Item, Tag, InfoTip } from '@web/ui';
import { PHASE_NAMES, PHASE_GLOSS, type Phase } from '../glosses';
import type { PhaseInfo } from '../manifest';

/** "Stabilize · week 1" beside the date, then the phase in plain words; its rules sit behind ⓘ. */
function PhaseChip() {
  const { data: p } = useApi<PhaseInfo>('/api/phases/current');
  if (!p) return null;
  return (
    <>
      <span className="phase-chip">
        <strong>{p.name}</strong> · week {p.week}
        <InfoTip label={`${p.name} rules`}>
          <ul className="phase-rules">{p.rules.map((r) => <li key={r}>{r}</li>)}</ul>
          {p.holdReason && <p>{p.holdReason}</p>}
        </InfoTip>
      </span>
      <span className="phase-gloss">{p.gloss}</span>
    </>
  );
}

/** Settings → Recovery phases: what each phase means, above the start date and the hand-picked override. */
function PhasesPanel() {
  const { data: p } = useApi<PhaseInfo>('/api/phases/current');
  return (
    <Section title="The three phases">
      <Group>
        {(Object.keys(PHASE_NAMES) as Phase[]).map((id) => (
          <Item key={id}>
            <div className="title"><div>{PHASE_NAMES[id]}</div><div className="sub">{PHASE_GLOSS[id]}</div></div>
            {p?.phase === id && <Tag tone="accent">You’re here, week {p.week}</Tag>}
          </Item>
        ))}
      </Group>
    </Section>
  );
}

export default defineWebModule({
  id: 'phases',
  widgets: { phase: PhaseChip },
  settingsPanel: PhasesPanel,
});
