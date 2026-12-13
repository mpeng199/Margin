/**
 * Status pickers that say what each status means (`statusGloss` in ../model), so Core and Maintain never show
 * up as bare jargon. `StatusMenu` is a chip that opens a menu, for a status shown on its own (a project's
 * header, a row); `StatusChoice` is a radio list for forms and sheets.
 */
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type ToggleEvent } from 'react';
import { Icon } from '@web/ui';
import { STATUS_NAME, statusGloss, type PickStatus, type Status } from '../model';
import { STATUS_LABEL, STATUS_TONE } from './shared';

export function StatusMenu({ value, options, onPick, label, wipLimit, blocked = {}, more = [], note, disabled }: {
  value: Status;
  options: readonly PickStatus[];
  onPick: (s: PickStatus) => void;
  /** Names the chip and its menu: "Status", "Lim Lab status". */
  label: string;
  wipLimit?: number;
  /** Options that can't be picked right now. Text says why under the option; `true` only dims it (say why in `note`). */
  blocked?: Partial<Record<PickStatus, string | true>>;
  /** Options that ask for something before anything changes. They show "…". */
  more?: readonly PickStatus[];
  /** One line under the options. */
  note?: ReactNode;
  disabled?: boolean;
}) {
  const id = `status-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const items = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
  // Opening moves focus to the current status; arrows, Home and End move through the options.
  const onToggle = (e: ToggleEvent<HTMLDivElement>) => {
    const isOpen = e.newState === 'open';
    setOpen(isOpen);
    if (isOpen) (items().find((b) => b.getAttribute('aria-checked') === 'true') ?? items()[0])?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : null;
    if (to !== null) { e.preventDefault(); list[(to + list.length) % list.length]?.focus(); }
    else if (e.key === 'Tab') menu.current?.hidePopover();
  };
  return (
    <>
      <button type="button" className="pj-status" data-tone={STATUS_TONE[value] ?? 'plain'} popoverTarget={id} aria-haspopup="menu" aria-expanded={open}
        aria-label={`${label}: ${STATUS_LABEL[value]}`} title={disabled ? undefined : 'Change status'} disabled={disabled}
        style={{ anchorName: `--${id}` } as CSSProperties} onClick={(e) => e.stopPropagation()}>
        {STATUS_LABEL[value]}<Icon name="ChevronDown" size={12} strokeWidth={2.25} />
      </button>
      <div id={id} ref={menu} popover="auto" role="menu" aria-label={label} className="menu-pop pj-status-menu"
        style={{ positionAnchor: `--${id}` } as CSSProperties} onToggle={onToggle} onKeyDown={onKeyDown}>
        {options.map((s) => {
          const why = blocked[s];
          const current = s === value;
          return (
            <button key={s} type="button" role="menuitemradio" aria-checked={current} aria-disabled={why ? true : undefined}
              onClick={(e) => {
                e.stopPropagation();
                if (why) return;
                menu.current?.hidePopover();
                if (!current) onPick(s);
              }}>
              <span className="pj-mark" aria-hidden="true">{current && <Icon name="Check" size={13} strokeWidth={2.5} />}</span>
              <span className="pj-opt">
                <span className="pj-opt-name">{STATUS_NAME[s]}{more.includes(s) && !current ? '…' : ''}</span>
                <span className="pj-opt-gloss">{statusGloss(s, wipLimit)}</span>
                {typeof why === 'string' && <span className="pj-opt-why">{why}</span>}
              </span>
            </button>
          );
        })}
        {note && <div className="pj-status-note">{note}</div>}
      </div>
    </>
  );
}

/** Radio buttons for a status, each with what it means. */
export function StatusChoice<T extends PickStatus>({ legend, value, options, onChange, wipLimit, disabled }: {
  legend: string; value: T; options: readonly T[]; onChange: (s: T) => void; wipLimit?: number; disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="pj-choice" disabled={disabled}>
      <legend>{legend}</legend>
      {options.map((s) => (
        <label key={s} className="pj-choice-opt">
          <input type="radio" name={name} value={s} checked={s === value} onChange={() => onChange(s)} />
          <span className="pj-opt">
            <span className="pj-opt-name">{STATUS_NAME[s]}</span>
            <span className="pj-opt-gloss">{statusGloss(s, wipLimit)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
