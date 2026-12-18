import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { Icon, IconButton } from '../ui';
import { useApi } from '../lib/query';
import { useNavGroup, useSidebar, isAt, SIDEBAR_TOGGLE_ID } from './nav';

/** Where a detour's Back goes, and the place's name as the sidebar shows it ("Ask Claude"). */
export type Back = { to: string; label?: string };

/**
 * A toolbar button's label. When the toolbar runs out of room the label hides and the button shows only its icon
 * (or count); the label stays the button's name.
 */
export const ToolbarLabel = ({ children }: { children: ReactNode }) => <span className="tb-label">{children}</span>;

/**
 * Every screen renders inside a Page. Reading pages get a large title that moves into the toolbar
 * once you scroll past it; full-width tool pages (Calendar, Brain) keep a small toolbar title.
 * Pages in a sidebar group (Insights, Habits, Training) show the group's tabs under the title.
 * `back` puts "‹ Place" at the toolbar's leading edge, for detours that return where they came from.
 */
export function Page({ title, actions, children, width = 'wide', subtitle, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; width?: 'narrow' | 'wide' | 'full'; back?: Back }) {
  const [scrolled, setScrolled] = useState(false);
  const [loc, navigate] = useLocation();
  const pending = useApi<any[]>('/api/changesets?status=pending', { staleTime: 10_000 });
  const n = pending.data?.length ?? 0;
  const update = useApi<{ available: boolean; phase: string }>('/api/update/status', { staleTime: 60_000 });
  const group = useNavGroup(loc);
  const sidebar = useSidebar();
  const bar = useRef<HTMLDivElement>(null);
  const tool = width === 'full';
  // Grouped pages (Progress) are titled by the group; the tabs name the page.
  const grouped = !!group && group.items.length > 1;
  const heading = grouped ? group!.label : title;
  useLayoutEffect(() => fitToolbar(bar.current, tool)); // titles and actions change with the page's data
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => fitToolbar(el, tool)); // and the window's width
    ro.observe(el);
    return () => ro.disconnect();
  }, [tool]);
  return (
    <div className="main">
      <div ref={bar} className={`toolbar ${scrolled || tool ? 'scrolled' : ''}`}>
        {sidebar.collapsed && (
          <IconButton id={SIDEBAR_TOGGLE_ID} icon="PanelLeft" label="Sidebar" title={sidebar.open ? 'Hide Sidebar' : 'Show Sidebar'}
            aria-expanded={sidebar.open} aria-controls="app-sidebar" onClick={() => sidebar.setOpen(!sidebar.open)} />
        )}
        {back && <BackLink back={back} />}
        <h1 aria-hidden={!tool} tabIndex={tool ? -1 : undefined}>{heading}</h1>
        {tool && subtitle && <span className="tb-sub muted small">{subtitle}</span>}
        <div className="actions">
          {update.data?.available && (
            <button className="btn" onClick={() => navigate('/settings/update')} title="A new version of Margin is ready">
              <Icon name="ArrowDownToLine" size={14} /><ToolbarLabel>Update</ToolbarLabel>
            </button>
          )}
          {/* Review changes is where it points, so it hides there. */}
          {n > 0 && !isAt(loc, '/changes') && (
            <button className="btn" onClick={() => navigate('/changes')} title="Changes waiting for your review">
              <span className="pill-count">{n}</span><ToolbarLabel> To Review</ToolbarLabel>
            </button>
          )}
          {actions}
        </div>
      </div>
      <div className="content" onScroll={(e) => setScrolled((e.target as HTMLElement).scrollTop > 44)}>
        <div className={width === 'narrow' ? 'content-narrow' : width === 'wide' ? 'content-wide' : ''}>
          {!tool && (
            <header className="page-head">
              <div className="titles">
                <h1 tabIndex={-1}>{heading}</h1>
                {subtitle && !grouped && <div className="subtitle">{subtitle}</div>}
              </div>
            </header>
          )}
          {grouped && (
            <nav className="seg page-tabs" aria-label={group!.label}>
              {group!.items.map((i) => (
                <Link key={i.path} href={i.path} aria-current={loc.startsWith(i.path) ? 'page' : undefined}>{i.label}</Link>
              ))}
            </nav>
          )}
          {grouped && subtitle && <div className="subtitle page-note">{subtitle}</div>}
          {children}
        </div>
      </div>
    </div>
  );
}

/** macOS style: a chevron and the place's name. VoiceOver hears "Back to Ask Claude". */
function BackLink({ back }: { back: Back }) {
  const name = back.label ? `Back to ${back.label}` : 'Back';
  return (
    <Link href={back.to} className="btn plain tb-back" aria-label={name} title={name}>
      <Icon name="ChevronLeft" size={16} /><ToolbarLabel>{back.label ?? 'Back'}</ToolbarLabel>
    </Link>
  );
}

/**
 * The toolbar keeps to one line. Measured with every label showing: if the title or subtitle of a tool page would
 * be cut off, or anything would end past the toolbar's edge, it goes compact (`data-compact`): labelled buttons
 * show only their icon and keyboard hints hide. Past that, the title and subtitle truncate with an ellipsis. A
 * reading page's toolbar title only shows once you scroll, so cutting it short doesn't make the toolbar compact.
 */
function fitToolbar(bar: HTMLElement | null, tool: boolean) {
  if (!bar) return;
  bar.removeAttribute('data-compact');
  const end = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
  const over = [...bar.children].some((c) => c.getBoundingClientRect().right > end + 0.5);
  const cut = tool && [...bar.querySelectorAll<HTMLElement>(':scope > h1, :scope > .tb-sub, :scope > .tb-sub > *')].some((el) => el.scrollWidth > el.clientWidth);
  if (over || cut) bar.setAttribute('data-compact', '');
}
