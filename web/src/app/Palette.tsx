import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Command, defaultFilter } from 'cmdk';
import { useLocation } from 'wouter';
import { Icon } from '../ui';
import { usePaletteOpen, closePalette, openCapture } from './palette-store';
import { webModules, webModule } from '../lib/webModule';
import { useModules, type ModuleInfo } from '../lib/hooks';
import { useApi } from '../lib/query';
import { humanize } from './Settings';
import { SIDEBAR_TOGGLE_ID } from './nav';

/**
 * After a choice that goes somewhere, focus lands on the new page's title, as it does from the narrow sidebar. It waits
 * a few frames for a page that is still loading, and leaves focus alone if the page put it somewhere (a sheet, a field).
 */
function focusPageTitle(was: Element | null, frames = 30) {
  requestAnimationFrame(() => {
    const now = document.activeElement;
    if (now && now !== document.body && now !== was) return;
    const h = document.querySelector<HTMLElement>('.main .page-head h1, .main .toolbar h1:not([aria-hidden="true"])');
    if (h) h.focus();
    else if (frames > 1) focusPageTitle(was, frames - 1);
  });
}

/** Pages and actions first: a note titled "Late…" shouldn't outrank Work Late Tonight, nor a settings page the page itself. */
const filter = (value: string, search: string, keywords?: string[]) =>
  defaultFilter(value, search, keywords) * (value.startsWith('note ') ? 0.5 : value.startsWith('settings ') ? 0.8 : 1);
/** A settings page matches its own field names, so "wake time" finds Sleep and Schedule. */
const settingWords = (m: ModuleInfo) => [m.description, ...Object.entries<any>(m.settingsSchema?.properties ?? {}).map(([k, s]) => s.title ?? humanize(k))];

/** cmdk 1.1 ranks items within a group but never reorders the groups, so a search shows one flat list, best match first. */
function Grp({ flat, heading, children }: { flat: boolean; heading: string; children: ReactNode }) {
  return flat ? <>{children}</> : <Command.Group heading={heading}>{children}</Command.Group>;
}

export function Palette({ nav }: { nav: ModuleInfo['nav'] }) {
  const open = usePaletteOpen();
  const [, navigate] = useLocation();
  const [search, setSearch] = useState('');
  const modules = useModules();
  const on = (modules.data ?? []).filter((m) => m.enabled);
  const enabled = new Set(on.map((m) => m.id));
  const projects = useApi<any[]>(enabled.has('projects') && open ? '/api/projects' : null);
  const notes = useApi<{ id: string; title: string; area: string }[]>(enabled.has('brain') && open ? '/api/brain/titles' : null);
  useEffect(() => { if (!open) setSearch(''); }, [open]);
  // What had focus as the palette opened, read while rendering: once it mounts, its search field has focus.
  const opener = useRef<Element | null>(null);
  const wasOpen = useRef(false);
  if (open !== wasOpen.current) {
    wasOpen.current = open;
    if (open) opener.current = document.activeElement;
  }
  if (!open) return null;
  /** Close and put focus back where it was. Search from the narrow sidebar hid with it, so its Sidebar button gets it. */
  const dismiss = () => {
    const el = opener.current;
    if (el instanceof HTMLElement && el !== document.body) {
      el.focus();
      if (document.activeElement !== el && el.closest('#app-sidebar')) document.getElementById(SIDEBAR_TOGGLE_ID)?.focus();
    }
    closePalette();
  };
  /** Close, then go: focus moves to the new page's title. */
  const go = (path: string) => { closePalette(); navigate(path); focusPageTitle(null); };
  const searching = search.trim().length >= 2;
  const commands = webModules.filter((w) => enabled.has(w.id)).flatMap((w) => w.commands ?? []);
  const groups = new Map<string, typeof commands>();
  for (const c of commands) { const g = c.group ?? 'Actions'; groups.set(g, [...(groups.get(g) ?? []), c]); }
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); dismiss(); } }}>
      <Command label="Search Margin" loop filter={filter} onKeyDown={(e) => { if (e.key === 'Escape') dismiss(); }}>
        <Command.Input autoFocus placeholder="Search pages, actions and settings" value={search} onValueChange={setSearch} />
        <Command.List>
          <Command.Empty>No matches.</Command.Empty>
          <Grp flat={searching} heading="Go to">
            {nav.map((n) => (
              <Command.Item key={n.id} value={`go ${n.label}`} keywords={n.keywords} onSelect={() => go(n.path)}>
                <Icon name={n.icon} /> {n.label}
                {n.shortcut && <span className="kbd">{n.shortcut.replace('Mod+', '⌘')}</span>}
              </Command.Item>
            ))}
            {(projects.data ?? []).filter((p) => p.status !== 'drop').map((p) => (
              <Command.Item key={p.id} value={`project ${p.name}`} onSelect={() => go(`/projects/${p.id}`)}>
                <span className="dot" style={{ width: 9, height: 9, borderRadius: 5, background: p.color, display: 'inline-block', margin: '0 3px' }} /> {p.name}<span className="kbd">Project</span>
              </Command.Item>
            ))}
          </Grp>
          <Grp flat={searching} heading="Actions">
            <Command.Item value="quick capture" keywords={['new task', 'add task', 'inbox', 'jot']} onSelect={() => { dismiss(); openCapture(); }}>
              <Icon name="Plus" /> Quick Capture <span className="kbd">⌘N</span>
            </Command.Item>
            <Command.Item value="changes to review" keywords={['pending', 'approve', 'apply', 'proposed']} onSelect={() => go('/changes')}><Icon name="GitPullRequestArrow" /> Changes to Review</Command.Item>
            <Command.Item value="open settings" keywords={['preferences']} onSelect={() => go('/settings')}><Icon name="Settings" /> Settings <span className="kbd">⌘,</span></Command.Item>
          </Grp>
          {[...groups.entries()].map(([g, list]) => (
            <Grp key={g} flat={searching} heading={g}>
              {list.map((c) => (
                <Command.Item key={c.id} value={`${g} ${c.label}`} keywords={c.keywords} onSelect={async () => {
                  // Focus goes back first, so a sheet the command opens returns it there; if the command goes somewhere, the title gets it.
                  dismiss();
                  const was = document.activeElement;
                  let went = false;
                  const to = (path: string) => { went = true; navigate(path); };
                  const out = await c.run({ navigate: to });
                  if (typeof out === 'string') to(out);
                  if (went) focusPageTitle(was);
                }}>
                  {c.label}{c.shortcut && <span className="kbd">{c.shortcut}</span>}
                </Command.Item>
              ))}
            </Grp>
          ))}
          {searching && (
            <Grp flat={searching} heading="Settings">
              {on.filter((m) => m.hasSettings || webModule(m.id)?.settingsPanel).map((m) => (
                <Command.Item key={m.id} value={`settings ${m.name}`} keywords={settingWords(m)} onSelect={() => go(`/settings/${m.id}`)}>
                  <Icon name="Settings" /> {m.name}<span className="kbd">Settings</span>
                </Command.Item>
              ))}
            </Grp>
          )}
          {searching && !!notes.data?.length && (
            <Grp flat={searching} heading="Notes">
              {notes.data.map((n) => (
                <Command.Item key={n.id} value={`note ${n.title} ${n.area}`} onSelect={() => go(`/brain/${n.id}`)}>
                  <Icon name="FileText" /> {n.title}<span className="kbd">{n.area ? `Note · ${n.area}` : 'Note'}</span>
                </Command.Item>
              ))}
            </Grp>
          )}
        </Command.List>
      </Command>
    </div>
  );
}
