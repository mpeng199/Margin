import { useEffect, useMemo, useState, type FocusEvent, type MouseEvent } from 'react';
import { Link, Route, Switch, useLocation, Redirect } from 'wouter';
import { Icon, Button, IconButton } from '../ui';
import { useModules, useDay, useHotkey, isTyping, useMedia } from '../lib/hooks';
import { webModules } from '../lib/webModule';
import { useAction, useApi } from '../lib/query';
import { fmtTime } from '../lib/format';
import { Palette } from './Palette';
import { CaptureSheet } from './CaptureSheet';
import { Page } from './Page';
import { openPalette, openCapture } from './palette-store';
import { ChangeSetsPage, ChangeSetPage } from './ChangeSets';
import { SettingsPage } from './Settings';
import { WidgetSlot } from './WidgetSlot';
import { CapturePanel } from './CapturePanel';
import { useNav, sidebarItems, isAt, SidebarContext, SIDEBAR_TOGGLE_ID } from './nav';

/** After choosing a place from the sidebar overlay, focus lands on the new page's title. */
const focusPageTitle = () => document.querySelector<HTMLElement>('.main .page-head h1, .main .toolbar h1:not([aria-hidden="true"])')?.focus();
const focusSidebarToggle = () => document.getElementById(SIDEBAR_TOGGLE_ID)?.focus();

export function Shell() {
  const modules = useModules();
  const day = useDay();
  const [loc, navigate] = useLocation();
  const mode = day.data?.mode ?? 'day';
  const workAllowed = day.data?.workAllowed ?? true;
  const onboarded = useOnboarded();
  // At 900 px and less the sidebar hides behind the toolbar's Sidebar button and opens over the content.
  const narrow = useMedia('(max-width: 900px)');
  const [navOpen, setNavOpen] = useState(false);
  const sidebar = useMemo(() => ({ collapsed: narrow, open: narrow && navOpen, setOpen: setNavOpen }), [narrow, navOpen]);
  useEffect(() => setNavOpen(false), [loc, narrow]); // choosing a place, ⌘1…⌘9 or a wider window closes it
  useEffect(() => {
    if (!sidebar.open) return;
    // Opening moves focus to the current place; Escape closes and returns focus to the Sidebar button.
    const side = document.getElementById('app-sidebar');
    (side?.querySelector<HTMLElement>('[aria-current="page"]') ?? side?.querySelector<HTMLElement>('nav a[href]'))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector(':popover-open')) return;
      e.preventDefault();
      setNavOpen(false);
      focusSidebarToggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebar.open]);

  useEffect(() => {
    document.documentElement.dataset.mode = mode === 'evening' && !day.data?.unlockedUntil ? 'evening' : mode;
  }, [mode, day.data?.unlockedUntil]);

  useHotkey('Mod+k', () => openPalette());
  useHotkey('Mod+n', () => openCapture());
  useHotkey('Mod+,', () => navigate('/settings'));
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (isTyping(e) || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 9) { // the same shortcuts as the native Go menu
        const entry = navMain.find((x) => x.shortcut === `Mod+${n}`);
        if (entry) { e.preventDefault(); navigate(entry.path); }
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
  // Electron menu → route
  useEffect(() => {
    const w = window as any;
    w.margin?.onNavigate?.((path: string) => navigate(path));
    w.margin?.onCapture?.(() => openCapture());
  }, [navigate]);

  const enabled = (modules.data ?? []).filter((m) => m.enabled);
  const nav = useNav();
  const navMain = nav.filter((n) => n.shortcut);
  const navSecondary = nav.filter((n) => n.section === 'secondary');
  const workPaths = useMemo(() => new Set(nav.filter((n) => n.work).map((n) => n.path)), [nav]);
  const enabledIds = new Set(enabled.map((m) => m.id));
  const routes = webModules.filter((w) => enabledIds.has(w.id)).flatMap((w) => w.routes ?? []);

  if (loc === '/capture-panel') return <CapturePanel />;
  if (!modules.data || !day.data) return <div className="app no-sidebar"><div className="main" /></div>;
  if (onboarded === false && !loc.startsWith('/onboarding') && enabledIds.has('onboarding')) return <Redirect to="/onboarding" />;

  const evening = mode === 'evening' && !workAllowed;
  const locked = !workAllowed;
  const isWork = (path: string) => workPaths.has(path) || routes.some((r) => r.work && matchPath(r.path, path));
  const fullscreen = loc.startsWith('/onboarding');
  const hasSidebar = !evening && !fullscreen;
  const collapsed = hasSidebar && narrow;
  const closeNav = () => { setNavOpen(false); focusSidebarToggle(); };
  // In the overlay: a place closes it and focus moves to that page; Search closes it for the palette.
  const onSideClick = (e: MouseEvent) => {
    if (!collapsed) return;
    const t = e.target as HTMLElement;
    if (t.closest('a[href]')) { setNavOpen(false); requestAnimationFrame(focusPageTitle); }
    else if (t.closest('.side-search')) setNavOpen(false);
  };
  // Tabbing out of the overlay closes it, as clicking outside does.
  const onSideBlur = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (collapsed && to && !e.currentTarget.contains(to)) setNavOpen(false);
  };

  return (
    <SidebarContext.Provider value={hasSidebar ? sidebar : NO_SIDEBAR}>
      <div className={`app ${hasSidebar ? '' : 'no-sidebar'} ${collapsed ? 'collapsed' : ''} ${sidebar.open ? 'nav-open' : ''}`}>
        {hasSidebar ? (
          <aside id="app-sidebar" className="sidebar" aria-label="Sidebar" onClick={onSideClick} onBlur={onSideBlur}>
            {collapsed && <IconButton className="side-hide" icon="PanelLeft" label="Sidebar" title="Hide Sidebar" aria-expanded={sidebar.open} aria-controls="app-sidebar" onClick={closeNav} />}
            <button type="button" className="side-search" onClick={openPalette}><Icon name="Search" size={14} /><span>Search</span><span className="kbd">⌘K</span></button>
            <nav>
              {sidebarItems(nav).map((n) => <NavItem key={n.id} n={n} locked={locked && !!n.work} current={n.paths.some((p) => isAt(loc, p))} />)}
              <MoreItems items={nav.filter((n) => n.section === 'more')} loc={loc} locked={locked} />
            </nav>
            <div className="side-foot">
              {navSecondary.map((n) => <NavItem key={n.id} n={n} locked={locked && !!n.work} current={isAt(loc, n.path)} />)}
              <NavItem n={{ path: '/settings', icon: 'Settings', label: 'Settings' }} locked={false} current={isAt(loc, '/settings')} />
            </div>
          </aside>
        ) : <div />}
        {sidebar.open && collapsed && <div className="side-scrim" onClick={closeNav} />}
        {/* A work view reached in the evening (⌘K, a link) says why it's closed instead of showing the evening as if nothing happened. */}
        {evening && !loc.startsWith('/help') && !loc.startsWith('/settings') && !loc.startsWith('/shutdown') && (!isWork(loc) || loc === '/' || isAt(loc, '/today')) ? (
          <EveningView />
        ) : locked && isWork(loc) ? (
          <StopGate mode={mode} />
        ) : (
          <Switch>
            <Route path="/changes" component={ChangeSetsPage} />
            <Route path="/changes/:id">{(p) => <ChangeSetPage id={p.id} />}</Route>
            <Route path="/settings">{() => <SettingsPage />}</Route>
            <Route path="/settings/:module">{(p) => <SettingsPage module={p.module} />}</Route>
            {routes.map((r) => <Route key={r.path} path={r.path} component={r.component} />)}
            <Route path="/"><Redirect to={mode === 'offday' ? '/offday' : '/today'} /></Route>
            <Route><Page title="Not found"><p className="muted">Nothing lives at {loc}.</p></Page></Route>
          </Switch>
        )}
        <Palette nav={nav} />
        <CaptureSheet />
      </div>
    </SidebarContext.Provider>
  );
}

const NO_SIDEBAR = { collapsed: false, open: false, setOpen: () => {} };

/** Pages that aren't one of the five places, folded under More. It opens by itself while you're on one of them. */
function MoreItems({ items, loc, locked }: { items: { id: string; path: string; icon: string; label: string; work?: boolean }[]; loc: string; locked: boolean }) {
  const here = items.some((n) => isAt(loc, n.path));
  const saved = () => localStorage.getItem('margin.sidebar.more') === 'open';
  const [open, setOpen] = useState(() => here || saved());
  useEffect(() => setOpen(here || saved()), [here]);
  if (!items.length) return null;
  const toggle = () => { localStorage.setItem('margin.sidebar.more', open ? 'closed' : 'open'); setOpen(!open); };
  return (
    <>
      <button type="button" className="side-section side-toggle" aria-expanded={open} onClick={toggle}>
        More <Icon name={open ? 'ChevronDown' : 'ChevronRight'} size={13} />
      </button>
      {open && items.map((n) => <NavItem key={n.id} n={n} locked={locked && !!n.work} current={isAt(loc, n.path)} />)}
    </>
  );
}

function NavItem({ n, current, locked }: { n: { path: string; icon: string; label: string }; current: boolean; locked: boolean }) {
  return (
    <Link href={n.path} className={`side-item ${locked ? 'locked' : ''}`} aria-current={current ? 'page' : undefined}>
      <Icon name={locked ? 'Moon' : n.icon} size={17} />
      <span>{n.label}</span>
    </Link>
  );
}

function matchPath(pattern: string, path: string) {
  const re = new RegExp('^' + pattern.replace(/:[^/]+/g, '[^/]+') + '$');
  return re.test(path);
}

/** undefined while loading; true when onboarding is finished or the module is off. */
function useOnboarded(): boolean | undefined {
  const modules = useModules();
  const has = modules.data?.some((m) => m.id === 'onboarding' && m.enabled);
  const { data } = useApi<{ completed: boolean }>(has ? '/api/onboarding/state' : null, { staleTime: 60_000 });
  if (!modules.data) return undefined;
  if (!has) return true;
  return data?.completed;
}

/** Evening mode: only capture, leisure, and the lights-out countdown. Work takes a deliberate tap. */
function EveningView() {
  const day = useDay();
  const brk = useAction('post', '/api/day/break-stop');
  const settings = useApi<{ breakStopUnlockMin: number }>('/api/settings/day');
  const [, navigate] = useLocation();
  const done = !!day.data?.shutdownAt;
  return (
    <div className="main evening-main">
      <div className="toolbar"><div className="actions"><Button variant="plain" icon="LifeBuoy" onClick={() => navigate('/help')}>Get Help</Button></div></div>
      <div className="content">
        <div className="content-narrow evening-stack">
          <WidgetSlot slot="evening" />
          <div className="evening-foot">
            <button className="btn plain small" onClick={() => brk.mutate({ view: 'evening' } as any)}>
              I’m breaking my stop
            </button>
            <p className="faint tiny">Opens work views for {settings.data?.breakStopUnlockMin ?? 45} minutes and logs it. No judgment, just data.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function StopGate({ mode }: { mode: string }) {
  const day = useDay();
  const brk = useAction('post', '/api/day/break-stop');
  const [loc, navigate] = useLocation();
  const off = mode === 'offday';
  return (
    <Page title={off ? 'Off-day' : 'Evening'} width="narrow">
      <div className="gate">
        <Icon name={off ? 'Sunrise' : 'Moon'} size={28} strokeWidth={1.5} />
        <h2>{off ? 'Today is your day off.' : `Your stop was ${day.data ? fmtTime(day.data.anchors.effectiveStop) : ''}.`}</h2>
        <p className="muted">{off ? 'Work views are hidden until tomorrow.' : 'Work views stay closed until morning.'}</p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <Button onClick={() => navigate(off ? '/offday' : '/')}>{off ? 'Back to Off-day' : 'Back to Evening'}</Button>
          <Button variant="plain" onClick={() => brk.mutate({ view: loc } as any)}>I’m breaking my stop</Button>
        </div>
        <p className="faint tiny" style={{ marginTop: 10 }}>Logged without commentary. It shows up in your weekly review.</p>
      </div>
    </Page>
  );
}
