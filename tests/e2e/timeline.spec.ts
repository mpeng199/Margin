/**
 * A project's timeline in the browser: arrow keys and dragging move items, and every move goes through
 * the Review Change sheet first. The drag crosses Nov 1 2026, when clocks fall back an hour.
 */
import { test, expect, type Page } from '@playwright/test';
import { post, ready } from './setup';

const item = (page: Page, label: string) => page.getByRole('button', { name: new RegExp(`^${label}\\. Left and right arrows`) });

test('arrow keys and dragging move timeline items after a review', async ({ page }) => {
  await ready(page, '2026-10-26T15:30:00-04:00');
  const [p] = await post<{ id: string }[]>(page, '/api/projects/onboarding', { items: [{ name: `Timeline Check ${Date.now()}`, status: 'core' }] });
  const schedule = (op: object) => post(page, `/api/projects/${p.id}/schedule`, { ...op, confirm: true });
  await schedule({ op: 'add_milestone', title: 'Poster draft', date: '2026-10-29' });
  await schedule({ op: 'add_phase', title: 'Research', start: '2026-10-27', end: '2026-11-04' });

  await page.goto(`/projects/${p.id}`);
  await page.getByRole('button', { name: 'Timeline' }).click();
  const sheet = page.getByRole('dialog', { name: 'Review Change' });

  // → moves a milestone one day, once the change is reviewed.
  await item(page, 'Milestone: Poster draft, Thu, Oct 29').focus();
  await page.keyboard.press('ArrowRight');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText(/Poster draft/).first()).toBeVisible();
  await sheet.getByRole('button', { name: 'Move' }).click();
  await expect(page.getByText('Timeline updated.')).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(item(page, 'Milestone: Poster draft, Fri, Oct 30')).toBeVisible();

  // Shift+← would move it a week back; Cancel leaves it where it is.
  await item(page, 'Milestone: Poster draft, Fri, Oct 30').focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  await expect(item(page, 'Milestone: Poster draft, Fri, Oct 30')).toBeVisible();

  // Dragging a phase three days right (Month zoom is 30 px a day) moves both ends across the DST change.
  const phase = item(page, 'Phase: Research, Tue, Oct 27 to Wed, Nov 4');
  await phase.scrollIntoViewIfNeeded();
  const box = (await phase.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 8 + 45, y, { steps: 4 });
  await page.mouse.move(box.x + 8 + 90, y, { steps: 4 });
  await page.mouse.up();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Move' }).click();
  await expect(sheet).toBeHidden();
  await expect(item(page, 'Phase: Research, Fri, Oct 30 to Sat, Nov 7')).toBeVisible();

  // A click without movement only selects; nothing to review.
  await item(page, 'Milestone: Poster draft, Fri, Oct 30').click();
  await expect(page.getByLabel('Move to date')).toBeVisible();
  await expect(sheet).toBeHidden();

  const saved = await (await page.request.get(`/api/projects/${p.id}`)).json();
  expect(saved.milestones.map((m: any) => [m.title, m.date])).toEqual([['Poster draft', '2026-10-30']]);
  expect(saved.phases.map((x: any) => [x.title, x.start, x.end])).toEqual([['Research', '2026-10-30', '2026-11-07']]);
});
