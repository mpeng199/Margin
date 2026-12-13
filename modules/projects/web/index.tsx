import './projects.css';
import { defineWebModule } from '@web/lib/module';
import { ProjectsPage } from './ProjectsPage';
import { ProjectPage, VIEWS } from './ProjectPage';

const currentId = () => /^\/projects\/([^/?]+)/.exec(window.location.pathname)?.[1] ?? null;

export default defineWebModule({
  id: 'projects',
  routes: [
    { path: '/projects', component: ProjectsPage, work: true },
    { path: '/projects/:id', component: ProjectPage, work: true },
  ],
  commands: [
    { id: 'projects.new', label: 'New Project', group: 'Projects', run: () => '/projects?new=1' },
    { id: 'projects.all', label: 'Show All Projects', group: 'Projects', run: () => '/projects' },
    ...VIEWS.map((v, i) => ({
      id: `projects.view.${v.value}`, label: `Project: ${v.label}`, group: 'Projects', shortcut: `⌘⌥${i + 1}`,
      run: () => { const id = currentId(); return id ? `/projects/${id}${v.value === 'overview' ? '' : `?v=${v.value}`}` : '/projects'; },
    })),
  ],
});
