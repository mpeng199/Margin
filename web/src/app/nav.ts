import { createContext, useContext } from 'react';
import { useModules, type ModuleInfo } from '../lib/hooks';

type Nav = ModuleInfo['nav'][number];

/**
 * The sidebar in a narrow window: hidden behind the toolbar's Sidebar button (the Shell owns the state, each
 * Page's toolbar shows the button). `collapsed` is false in wide windows and wherever there is no sidebar.
 */
export const SidebarContext = createContext<{ collapsed: boolean; open: boolean; setOpen: (open: boolean) => void }>({ collapsed: false, open: false, setOpen: () => {} });
export const useSidebar = () => useContext(SidebarContext);
/** The toolbar's Sidebar button; focus returns here when the sidebar closes. */
export const SIDEBAR_TOGGLE_ID = 'sidebar-toggle';

/** Sidebar groups: several pages behind one sidebar item, switched with tabs under the title. */
export const GROUPS: Record<string, { label: string; icon: string }> = {
  progress: { label: 'Progress', icon: 'ChartNoAxesColumn' },
};

/** Every enabled module's nav entries, in order. */
export function useNav(): Nav[] {
  const { data } = useModules();
  return (data ?? []).filter((m) => m.enabled).flatMap((m) => m.nav).sort((a, b) => a.order - b.order);
}

export const isAt = (loc: string, path: string) => loc === path || (path !== '/' && loc.startsWith(path + '/'));

export function useNavGroup(loc: string) {
  const nav = useNav();
  const here = nav.find((n) => n.group && isAt(loc, n.path));
  if (!here?.group) return null;
  return { id: here.group, label: GROUPS[here.group]?.label ?? here.group, items: nav.filter((n) => n.group === here.group) };
}

/** Main sidebar items: ungrouped entries, and one item per group that opens its first page. */
export function sidebarItems(nav: Nav[]) {
  const out: (Nav & { paths: string[] })[] = [];
  for (const n of nav.filter((x) => x.section === 'main')) {
    if (!n.group) { out.push({ ...n, paths: [n.path] }); continue; }
    const existing = out.find((o) => o.id === `group:${n.group}`);
    if (existing) { existing.paths.push(n.path); continue; }
    const g = GROUPS[n.group];
    out.push({ ...n, id: `group:${n.group}`, label: g?.label ?? n.label, icon: g?.icon ?? n.icon, paths: [n.path] });
  }
  return out;
}
