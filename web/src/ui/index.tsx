/**
 * Shared UI kit. Modules build screens from these so the app reads as one piece.
 * Vernacular: macOS System Settings (grouped inset lists), not a card grid.
 */
import { icons, Check as CheckIcon, X, Info } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref, type KeyboardEvent as ReactKeyboardEvent, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'wouter';
export { toast } from './toast';

type Btn = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'plain' | 'danger' | 'default'; size?: 'large' | 'small'; icon?: string; kbd?: string };
export function Button({ variant = 'default', size, icon, kbd, className = '', children, ...rest }: Btn) {
  const cls = ['btn', variant !== 'default' && variant, size, className].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} {...rest}>
      {icon && <Icon name={icon} size={14} />}
      {children}
      {kbd && <span className="kbd">{kbd}</span>}
    </button>
  );
}

export function IconButton({ icon, label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button type="button" className={`btn icon ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={16} />
    </button>
  );
}

const unknownIcons = new Set<string>();
/**
 * A lucide icon by its key in lucide-react's `icons` (PascalCase, e.g. 'CalendarDays'). Some named exports, such as
 * Trash2 or Music, are aliases that aren't keys there. An unknown name draws a plain circle; development warns once.
 */
export function Icon({ name, size = 16, strokeWidth = 1.75, className, style }: { name: string; size?: number; strokeWidth?: number; className?: string; style?: React.CSSProperties }) {
  let C = (icons as Record<string, any>)[name];
  if (!C) {
    if (import.meta.env.DEV && !unknownIcons.has(name)) {
      unknownIcons.add(name);
      console.warn(`Icon: “${name}” isn’t a key of lucide-react’s icons, so a circle shows in its place.`);
    }
    C = icons.Circle;
  }
  return <C size={size} strokeWidth={strokeWidth} className={className} style={style} aria-hidden="true" />;
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="toggle" disabled={disabled} onClick={() => onChange(!checked)} />;
}

/** Round completion checkbox (Reminders-style). */
export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} className="check" onClick={(e) => { e.stopPropagation(); onChange(!checked); }}>
      <CheckIcon size={11} strokeWidth={3} />
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="faint tiny">{hint}</small>}
    </label>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`input ${p.className ?? ''}`} />;
export const Select = ({ children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`select ${p.className ?? ''}`}>{children}</select>;
export const TextArea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`textarea ${p.className ?? ''}`} />;

const InTip = createContext(false);

/**
 * The reason behind a rule, one click away instead of printed under every heading.
 * Native popover (light dismiss, Escape, top layer) anchored to its ⓘ button. The tip's text is also the
 * button's description, so a screen reader reads the reason on focus without opening it.
 */
export function InfoTip({ children, label = 'Why?' }: { children: ReactNode; label?: string }) {
  const id = `tip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <>
      <button type="button" className="info-btn" popoverTarget={id} aria-label={label} aria-describedby={id} title={label} style={{ anchorName: `--${id}` } as CSSProperties}
        onClick={(e) => e.stopPropagation()}>
        <Info size={15} strokeWidth={2} aria-hidden="true" />
      </button>
      <div id={id} popover="auto" role="note" className="info-pop" style={{ positionAnchor: `--${id}` } as CSSProperties}>
        <InTip.Provider value={true}>{children}</InTip.Provider>
      </div>
    </>
  );
}

/** "5h 30m" with quiet units, for the sky cards. */
export function HoursMinutes({ min }: { min: number }) {
  const h = Math.floor(min / 60), m = min % 60;
  return <>{h > 0 && <>{h}<small>h</small> </>}{m}<small>m</small></>;
}

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean };
/**
 * "⋯" pull-down for a row's less frequent actions: one level, light-dismiss, closes on choice.
 * Keyboard, as a WAI-ARIA menu button: Return, Space or ↓ opens it on the first item (↑ on the last);
 * ↑ ↓ Home End move and skip disabled items; Escape closes it and returns to the ⋯; Tab closes it and moves on.
 */
export function Menu({ label, items }: { label: string; items: (MenuItem | false | null | undefined)[] }) {
  const id = `menu-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const startAt = useRef<'first' | 'last'>('first');
  const [open, setOpen] = useState(false);
  const choices = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
  const focusEnd = (end: 'first' | 'last') => { const c = choices(); c[end === 'first' ? 0 : c.length - 1]?.focus(); };
  useEffect(() => {
    const pop = ref.current;
    if (!pop) return;
    const onToggle = (e: Event) => {
      const now = (e as ToggleEvent).newState === 'open';
      setOpen(now);
      if (now) focusEnd(startAt.current);
      startAt.current = 'first';
    };
    pop.addEventListener('toggle', onToggle);
    return () => pop.removeEventListener('toggle', onToggle);
  }, []);
  const close = () => { ref.current?.hidePopover(); trigger.current?.focus(); };
  const onTriggerKey = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const end = e.key === 'ArrowUp' ? 'last' : 'first';
    if (ref.current?.matches(':popover-open')) return focusEnd(end);
    startAt.current = end;
    ref.current?.showPopover();
  };
  const onMenuKey = (e: ReactKeyboardEvent) => {
    const c = choices();
    const at = c.indexOf(document.activeElement as HTMLButtonElement);
    const go = (i: number) => { e.preventDefault(); c[(i + c.length) % c.length]?.focus(); };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(-1);
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close(); // the browser then moves focus on from the ⋯
  };
  return (
    <>
      <IconButton ref={trigger} icon="Ellipsis" label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={id} popoverTarget={id}
        style={{ anchorName: `--${id}` } as CSSProperties} onClick={(e) => e.stopPropagation()} onKeyDown={onTriggerKey} />
      <div id={id} ref={ref} popover="auto" role="menu" aria-label={label} className="menu-pop" style={{ positionAnchor: `--${id}` } as CSSProperties}
        onKeyDown={onMenuKey}>
        {items.map((it) => it && (
          <button key={it.label} type="button" role="menuitem" tabIndex={-1} className={it.danger ? 'danger' : undefined} disabled={it.disabled}
            onClick={(e) => { e.stopPropagation(); close(); it.onSelect(); }}>{it.label}</button>
        ))}
      </div>
    </>
  );
}

/**
 * A titled block. `why` is the one-line reason + source that every core rule carries; it sits
 * behind an ⓘ next to the title. `meta` is a short status shown inline ("2 open", "Optional").
 */
export function Section({ title, why, meta, end, footer, children, id }: { title?: ReactNode; why?: ReactNode; meta?: ReactNode; end?: ReactNode; footer?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="section" id={id}>
      {(title || end) && (
        <header>
          {title && <h2>{title}</h2>}
          {why && <InfoTip label={typeof title === 'string' ? `About ${title}` : undefined}>{why}</InfoTip>}
          {meta && <span className="meta">{meta}</span>}
          {end && <div className="end">{end}</div>}
        </header>
      )}
      {children}
      {footer && <footer>{footer}</footer>}
    </section>
  );
}

/** A step of the daily loop on Today. The first open step is highlighted by CSS; later ones wait. */
export function Step({ icon, title, status, cta, state, tone, onClick }: { icon: string; title: string; status: ReactNode; cta?: ReactNode; state: 'done' | 'todo' | 'live' | 'later'; tone?: 'amber'; onClick?: () => void }) {
  return (
    <button type="button" className="step" data-state={state} onClick={onClick}>
      <span className="step-icon">{state === 'done' ? <CheckIcon size={15} strokeWidth={2.5} /> : <Icon name={icon} size={15} />}</span>
      <span className="step-title">{title}</span>
      <span className={`step-status ${tone ?? ''}`}>{status}</span>
      {cta && <span className="step-cta">{cta} <Icon name="ArrowRight" size={13} /></span>}
    </button>
  );
}
/** A section that starts collapsed (Paused projects, the habit library): title, count, chevron. */
export function Disclosure({ title, count, defaultOpen = false, children }: { title: string; count?: number; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="section">
      <button type="button" className="disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'ChevronDown' : 'ChevronRight'} size={14} /> {title} {count != null && <span className="muted num">{count}</span>}
      </button>
      {open && children}
    </section>
  );
}
export function Group({ children, pad, className = '' }: { children: ReactNode; pad?: boolean; className?: string }) {
  return <div className={`group ${pad ? 'pad' : ''} ${className}`}>{children}</div>;
}
const CONTROLS = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';
/**
 * A row in a Group. With `onClick`, the whole row is one button: it takes focus, and Return or Space opens it
 * (a row given role="link" opens on Return only). That only works when nothing inside is interactive. A row that
 * also holds controls (a checkbox, a ⋯ menu) leaves `onClick` off and wraps its title in `ItemAction` instead.
 */
export function Item({ children, onClick, className = '', role, tabIndex, onKeyDown, ...rest }: { children: ReactNode; onClick?: () => void; className?: string } & Record<string, any>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (import.meta.env.DEV && onClick && ref.current?.querySelector(CONTROLS)) console.warn('Item: a row with onClick holds its own controls, so it can’t be a button. Use ItemAction for its main action.', ref.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const as = role ?? (onClick ? 'button' : undefined);
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (!onClick || e.defaultPrevented || e.target !== e.currentTarget || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter' || (e.key === ' ' && as !== 'link')) { e.preventDefault(); onClick(); }
  };
  return (
    <div ref={ref} className={`item ${onClick ? 'clickable' : ''} ${className}`} onClick={onClick} role={as} tabIndex={tabIndex ?? (onClick ? 0 : undefined)}
      onKeyDown={onClick || onKeyDown ? onKey : undefined} {...rest}>
      {children}
    </div>
  );
}
/**
 * The main action of a row that also holds its own controls: a link (`href`) or a button (`onClick`) around the
 * row's title. Its hit area stretches over the whole row and the row's controls sit above it, so the row is one
 * click target without a button inside a button. A button's content should be text and spans.
 */
export function ItemAction({ href, onClick, className = '', children, ...rest }: { href?: string; onClick?: () => void; className?: string; children: ReactNode } & Record<string, any>) {
  const cls = `item-action ${className}`;
  if (href) return <Link href={href} className={cls} {...rest}>{children}</Link>;
  return <button type="button" className={cls} onClick={onClick} {...rest}>{children}</button>;
}
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="empty">{children}{action && <div>{action}</div>}</div>;
}

export function Tag({ children, tone }: { children: ReactNode; tone?: 'accent' | 'amber' | 'green' | 'red' | 'dusk' }) {
  return <span className={`tag ${tone ?? ''}`}>{children}</span>;
}
export const Kbd = ({ children }: { children: ReactNode }) => <span className="kbd">{children}</span>;

export function Banner({ tone, icon, children, why, action, onDismiss }: { tone?: 'amber' | 'green' | 'red' | 'dusk'; icon: string; children: ReactNode; why?: ReactNode; action?: ReactNode; onDismiss?: () => void }) {
  return (
    <div className={`banner ${tone ?? ''}`} role={tone === 'red' ? 'alert' : 'status'}>
      <span className="icon"><Icon name={icon} size={18} /></span>
      <div className="body">{children}</div>
      {why && <InfoTip label="Why am I seeing this?">{why}</InfoTip>}
      {action}
      {onDismiss && <button className="btn icon" aria-label="Dismiss for today" title="Dismiss for today" onClick={onDismiss}><X size={14} /></button>}
    </div>
  );
}

/** What Tab reaches inside `root`, in order: rendered, enabled, not tabindex -1, and one stop per radio group. */
function tabStops(root: HTMLElement): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(`${CONTROLS}, [contenteditable]:not([contenteditable="false"])`)];
  return all.filter((el) => {
    if (el.tabIndex < 0 || el.matches(':disabled') || el.closest('[inert]') || !(el.checkVisibility?.({ visibilityProperty: true }) ?? el.getClientRects().length > 0)) return false;
    if (!(el instanceof HTMLInputElement && el.type === 'radio' && el.name)) return true;
    const group = all.filter((x): x is HTMLInputElement => x instanceof HTMLInputElement && x.type === 'radio' && x.name === el.name && x.form === el.form);
    return el === (group.find((x) => x.checked) ?? group[0]);
  });
}
/** Focus the first or last stop in a sheet, or the sheet itself when it has none. */
function focusEnd(dialog: HTMLElement, end: 'first' | 'last') {
  const stops = tabStops(dialog);
  (stops[end === 'first' ? 0 : stops.length - 1] ?? dialog).focus();
}
/** Where focus starts in a sheet: its first field or text button, never a ⓘ or an icon button when there's a choice. */
const FIRST_STOP = 'input, textarea, select, button:not(.btn.icon):not(.info-btn)';
/** Tab past a sheet's last control, or Shift+Tab before its first, lands on one of these and wraps around. */
const GUARD: CSSProperties = { position: 'fixed', width: 1, height: 0, overflow: 'hidden', opacity: 0, pointerEvents: 'none' };

/**
 * Modal sheet for one short task. Focus moves in (a field with autoFocus keeps it) and goes back to what had it
 * when the sheet closes. Tab and Shift+Tab cycle inside and never reach the page behind. Escape closes an open ⋯ menu
 * or ⓘ first, then the sheet. A sheet or the palette opened over this one gets the keys.
 */
export function Sheet({ open, onClose, title, subtitle, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  // What had focus as the sheet opened, read while rendering: by the time effects run, an autoFocus field inside has it.
  const opener = useRef<Element | null>(null);
  const wasOpen = useRef(false);
  if (open !== wasOpen.current) {
    wasOpen.current = open;
    if (open) opener.current = typeof document === 'undefined' ? null : document.activeElement;
  }
  useLayoutEffect(() => {
    const dialog = ref.current, overlay = dialog?.parentElement;
    if (!open || !dialog || !overlay) return;
    const back = opener.current instanceof HTMLElement && !dialog.contains(opener.current) ? opener.current : null;
    if (!dialog.contains(document.activeElement)) {
      const stops = tabStops(dialog);
      (stops.find((el) => el.matches(FIRST_STOP)) ?? stops[0] ?? dialog).focus();
    }
    const onTop = () => { const all = document.querySelectorAll('.overlay'); return all[all.length - 1] === overlay; };
    const onKey = (e: KeyboardEvent) => {
      if (!onTop()) return;
      if (e.key === 'Escape') {
        if (document.querySelector(':popover-open')) return; // the open ⋯ menu or ⓘ closes first
        e.stopPropagation();
        close.current();
      } else if (e.key === 'Tab' && !overlay.contains(document.activeElement)) {
        e.preventDefault(); // focus got behind the sheet (a toast, a script): Tab brings it back in
        focusEnd(dialog, e.shiftKey ? 'last' : 'first');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      // Unless something else took focus on purpose, it goes back to what had it before the sheet.
      const now = document.activeElement;
      if (back?.isConnected && (!now || now === document.body || dialog.contains(now))) back.focus();
    };
  }, [open]);
  if (!open) return null;
  const wrap = (end: 'first' | 'last') => () => { if (ref.current) focusEnd(ref.current, end); };
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <span tabIndex={0} data-focus-guard="" style={GUARD} onFocus={wrap('last')} />
      <div className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} tabIndex={-1} ref={ref}>
        <header>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
      <span tabIndex={0} data-focus-guard="" style={GUARD} onFocus={wrap('first')} />
    </div>
  );
}

/** Load vs capacity as one quiet bar. Amber only when the plan exceeds the day. */
export function CapacityBar({ loadMin, freeMin, compact }: { loadMin: number; freeMin: number; compact?: boolean }) {
  const over = loadMin > freeMin;
  const pct = freeMin > 0 ? Math.min(100, (loadMin / freeMin) * 100) : loadMin > 0 ? 100 : 0;
  return (
    <div className="capbar" data-over={over} style={{ height: compact ? 4 : 6 }} role="meter" aria-valuemin={0} aria-valuemax={freeMin} aria-valuenow={loadMin} aria-label="Planned load versus free time">
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Spinner() {
  return <span className="spinner" aria-label="Loading" />;
}

/** Why-line with source. Inline, the claim stays visible and the citation sits behind an ⓘ; inside a tip, both show. */
export function Why({ children, source }: { children: ReactNode; source?: string }) {
  const inTip = useContext(InTip);
  if (inTip) return <span className="why-line">{children}{source && <span className="source">{source}</span>}</span>;
  return <span className="why-line">{children}{source && <InfoTip label="Source">{source}</InfoTip>}</span>;
}
