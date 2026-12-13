import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { Icon, IconButton } from '../ui';
import { useApi } from '../lib/query';
import { useNavGroup, useSidebar, SIDEBAR_TOGGLE_ID } from './nav';

/**
 * Every screen renders inside a Page. Reading pages get a large title that moves into the toolbar
 * once you scroll past it; full-width tool pages (Calendar, Brain) keep a small toolbar title.
 * Pages in a sidebar group (Insights, Habits, Training) show the group's tabs under the title.
 */
export function Page({ title, actions, children, width = 'wide', subtitle }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; width?: 'narrow' | 'wide' | 'full' }) {
  const [scrolled, setScrolled] = useState(false);
  const [loc, navigate] = useLocation();
  const pending = useApi<any[]>('/api/changesets?status=pending', { staleTime: 10_000 });
  const n = pending.data?.length ?? 0;
  const update = useApi<{ available: boolean; phase: string }>('/api/update/status', { staleTime: 60_000 });
  const group = useNavGroup(loc);
  const sidebar = useSidebar();
  const tool = width === 'full';
  // Grouped pages (Progress) are titled by the group; the tabs name the page.
  const grouped = !!group && group.items.length > 1;
  const heading = grouped ? group!.label : title;
  return (
    <div className="main">
      <div className={`toolbar ${scrolled || tool ? 'scrolled' : ''}`}>
        {sidebar.collapsed && (
          <IconButton id={SIDEBAR_TOGGLE_ID} icon="PanelLeft" label="Sidebar" title={sidebar.open ? 'Hide Sidebar' : 'Show Sidebar'}
            aria-expanded={sidebar.open} aria-controls="app-sidebar" onClick={() => sidebar.setOpen(!sidebar.open)} />
        )}
        <h1 aria-hidden={!tool} tabIndex={tool ? -1 : undefined}>{heading}</h1>
        {tool && subtitle && <span className="muted small">{subtitle}</span>}
        <div className="actions">
          {update.data?.available && (
            <button className="btn" onClick={() => navigate('/settings/update')} title="A new version of Margin is ready">
              <Icon name="ArrowDownToLine" size={14} /> Update
            </button>
          )}
          {n > 0 && (
            <button className="btn" onClick={() => navigate('/changes')} title="Changes waiting for your review">
              <span className="pill-count">{n}</span> To Review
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
