/**
 * Ask Claude in the browser, against the dev daemon's scripted stand-in (no account, same answer every time):
 * the off state, a starter question, a proposal that waits in a change set, the conversation surviving a
 * trip to review it, and the care path.
 */
import { test, expect } from '@playwright/test';
import { post, ready } from './setup';

test('Ask reads, proposes changes for review, and answers a crisis with care', async ({ page }) => {
  await ready(page, '2026-10-26T15:30:00-04:00');
  await post(page, '/api/ai/dev/scripted', { on: false });
  await page.goto('/ask');
  await expect(page.getByText('Claude is off.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Claude Settings' })).toBeVisible();

  await post(page, '/api/ai/dev/scripted', { on: true });
  await page.reload();

  // A starter question: Claude reads capacity and tasks and answers in Markdown.
  await page.getByText('What should I do first tonight?').click();
  await expect(page.locator('.ai-md strong').first()).toHaveText(/^\d+ min free$/);
  await expect(page.locator('.ai-md li').first()).toHaveText(/^Start with “.+”\.$/);
  await expect(page.locator('.ai-tools').first()).toContainText('get_capacity');
  await expect(page.locator('.ai-tools').first()).toContainText('list_tasks');

  // A move becomes a pending change set. Nothing is applied from here.
  const box = page.getByRole('textbox', { name: 'Message to Claude' });
  await box.fill('Move the APUSH reading to tomorrow');
  await box.press('Enter');
  await expect(page.getByText('I queued one change: move “Read APUSH ch. 12 and outline” to Tue, Oct 27.')).toBeVisible();
  await expect(page.getByText('Claude proposed changes. Nothing is applied until you review them.')).toBeVisible();
  await page.getByRole('button', { name: 'Review Changes' }).click();
  await expect(page).toHaveURL(/\/changes\//);
  await expect(page.getByText('Move “Read APUSH ch. 12 and outline” to Tue, Oct 27', { exact: true })).toBeVisible();
  const pending = await (await page.request.get('/api/changesets?status=pending')).json();
  expect(pending.some((s: any) => s.source === 'claude' && s.title === 'From Ask: Move the APUSH reading to tomorrow')).toBe(true);

  // The review page leads back to Ask, and the conversation is still there.
  await page.getByRole('link', { name: 'Back to Ask Claude' }).click();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.getByText('Move the APUSH reading to tomorrow')).toBeVisible();

  // Crisis language: the care message, and a way to Get help.
  await box.fill('Honestly everything feels hopeless lately');
  await box.press('Enter');
  await expect(page.getByText(/call or text 988/)).toBeVisible();
  await expect(page.getByText('The Get help page is ready whenever you want it.')).toBeVisible();
  await page.getByRole('button', { name: 'Open Get Help' }).click();
  await expect(page).toHaveURL(/\/help$/);

  // New Chat starts over.
  await page.goBack();
  await page.getByRole('button', { name: 'New Chat' }).click();
  await expect(page.getByText('What should I do first tonight?')).toBeVisible();
  await post(page, '/api/ai/dev/scripted', { on: false });
});
