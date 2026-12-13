/**
 * Setup for the feature specs, which share the :7320 daemon (playwright.config.ts): onboarding finished
 * through the API, the clock set, mock accounts synced. Each spec makes its own data on top, so specs pass
 * alone and in any order.
 */
import { expect, type Page } from '@playwright/test';

export const H = { 'x-margin': '1' };

export const clock = (page: Page, iso: string) => page.request.post('/api/dev/clock', { data: { iso }, headers: H });

export async function post<T = any>(page: Page, path: string, data?: unknown): Promise<T> {
  const r = await page.request.post(path, { headers: H, data });
  expect(r.ok(), `${path}: ${r.status()} ${await r.text()}`).toBe(true);
  return r.json();
}

export async function ready(page: Page, at: string) {
  await clock(page, at);
  const st = await (await page.request.get('/api/onboarding/state')).json();
  if (!st.completed) await post(page, '/api/onboarding/complete');
  await post(page, '/api/todoist/sync');
  await post(page, '/api/google/sync');
}
