import { defineConfig, devices } from '@playwright/test';

/** Records the end-user demo video against the isolated demo stack (docker-compose.demo.yml). */
export default defineConfig({
  testDir: '.',
  testMatch: 'record-demo.ts',
  timeout: 20 * 60_000,
  workers: 1,
  reporter: 'line',
  outputDir: './output',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.DEMO_URL ?? 'http://localhost:8090',
    viewport: { width: 1440, height: 900 },
    video: { mode: 'on', size: { width: 1440, height: 900 } },
    launchOptions: { slowMo: 90 },
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
  },
});
