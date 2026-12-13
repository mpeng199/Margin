import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

// Two fresh daemons, each with its own data dir, mock accounts, and a pinned start time (Monday Oct 26 2026,
// 3:30 PM), so runs are deterministic. Uses installed Chrome.
//  - first-run (:7319): flow.spec.ts, the click-through that starts at onboarding.
//  - features (:7320): every other spec. Each one finishes onboarding through the API, sets the clock and
//    makes its own data (tests/e2e/setup.ts), so they pass alone and in any order.
const stamp = Date.now();
const daemon = (port: number) => ({
  command: 'node --no-warnings --import tsx src/daemon.ts',
  url: `http://127.0.0.1:${port}/api/health`,
  reuseExistingServer: false,
  env: {
    MARGIN_PORT: String(port), MARGIN_DATA_DIR: path.join(os.tmpdir(), `margin-e2e-${port}-${stamp}`), MARGIN_KEYCHAIN: 'memory',
    MARGIN_NOTIFY: 'log', MARGIN_DEV: '1', MARGIN_FAKE_NOW: '2026-10-26T15:30:00-04:00',
  },
});

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  use: { channel: 'chrome', headless: true, viewport: { width: 1280, height: 860 }, trace: 'retain-on-failure' },
  projects: [
    { name: 'first-run', testMatch: 'flow.spec.ts', use: { baseURL: 'http://127.0.0.1:7319' } },
    { name: 'features', testIgnore: 'flow.spec.ts', use: { baseURL: 'http://127.0.0.1:7320' } },
  ],
  webServer: [daemon(7319), daemon(7320)],
});
