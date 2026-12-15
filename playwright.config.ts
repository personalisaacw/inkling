import { defineConfig, devices } from '@playwright/test';

const port = process.env.E2E_PORT ?? '8787';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  // Timing specs (tagged @perf) depend on machine load: run them on purpose with PERF=1.
  grepInvert: process.env.PERF === '1' ? undefined : /@perf/,
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run demo:ci',
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: process.env.E2E_REUSE === '1',
    timeout: 180_000,
    env: { ...(process.env as Record<string, string>), SITE_URL: `http://localhost:${port}` },
  },
});
