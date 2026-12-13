/**
 * Insights in the browser: two weeks of check-ins, one night across Nov 1 2026 (clocks fall back an hour),
 * then the range switch, chart tooltips by focus and keyboard, and the tables behind the charts.
 */
import { test, expect, type Page } from '@playwright/test';
import { post, ready } from './setup';

const card = (page: Page, title: string) => page.locator('.ins-card', { has: page.getByRole('heading', { name: title, exact: true }) });

test('charts read the check-ins, including the night the clocks went back', async ({ page }) => {
  await ready(page, '2026-11-09T19:00:00-05:00');
  // Oct 28 (Wed) through Nov 9 (Mon): in bed at 10:30 PM, up at 6:30 on weekdays and 8:00 on weekends.
  const dates = Array.from({ length: 13 }, (_, i) => (i < 4 ? `2026-10-${28 + i}` : `2026-11-${String(i - 3).padStart(2, '0')}`));
  for (const [i, date] of dates.entries()) {
    const weekend = ['2026-10-31', '2026-11-01', '2026-11-07', '2026-11-08'].includes(date);
    await post(page, '/api/checkin/submit', { date, bedtime: '22:30', wakeTime: weekend ? '08:00' : '06:30', energy: [6, 7, 5, 8][i % 4] });
  }

  await page.goto('/insights');
  await expect(page.getByText('Sep 20 – Nov 9')).toBeVisible(); // 8 weeks, weeks start on Sunday
  await page.getByRole('group', { name: 'Range' }).getByRole('button', { name: '4 weeks' }).click();
  await expect(page.getByText('Oct 18 – Nov 9')).toBeVisible();

  // Sleep: the night into Sun, Nov 1 was 10h 30m of elapsed time (9h 30m on the clock, plus the repeated hour).
  const sleep = card(page, 'Sleep duration');
  await expect(sleep.getByRole('img', { name: 'Hours of sleep each night, with the 8 to 10 hour target shaded' })).toBeVisible();
  await sleep.locator('[aria-label="Sun, Nov 1: Sleep 10h 30m"]').focus();
  const tip = sleep.getByRole('tooltip');
  await expect(tip).toContainText('Sun, Nov 1');
  await expect(tip).toContainText('10h 30m');
  await sleep.locator('[aria-label="Mon, Nov 2: Sleep 8h"]').focus();
  await expect(tip).toContainText('Mon, Nov 2');

  await sleep.getByText('View as table').click();
  await expect(sleep.getByRole('row', { name: 'Sun, Nov 1 10h 30m' })).toBeVisible();
  await expect(sleep.getByRole('row', { name: 'Sat, Oct 31 9h 30m' })).toBeVisible();
  await expect(sleep.getByRole('row', { name: 'Mon, Nov 2 8h' })).toBeVisible();

  // Wake time keeps the wall clock across the change.
  const wake = card(page, 'Wake time');
  await wake.getByText('View as table').click();
  await expect(wake.getByRole('row', { name: 'Sun, Nov 1 8:00 AM' })).toBeVisible();
  await expect(wake.getByRole('row', { name: 'Mon, Nov 2 6:30 AM' })).toBeVisible();

  // Energy: focus shows the latest morning; arrow keys step through the days; Escape hides the tooltip.
  const energy = card(page, 'Energy each morning');
  const chart = energy.getByRole('img', { name: 'Energy rating from the morning check-in, 0 to 10' });
  await chart.focus();
  const etip = energy.getByRole('tooltip');
  await expect(etip).toContainText('Mon, Nov 9');
  await expect(etip.getByText('6', { exact: true })).toBeVisible(); // Nov 9 is the 13th check-in: energy 6
  await page.keyboard.press('ArrowLeft');
  await expect(etip).toContainText('Sun, Nov 8');
  await page.keyboard.press('Escape');
  await expect(etip).toBeHidden();

  // Pointer: hovering the chart shows the nearest day.
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width - 12, box.y + box.height / 2);
  await expect(etip).toContainText('Mon, Nov 9');
});
