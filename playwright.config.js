import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'test/visual',
  snapshotPathTemplate: '{testDir}/snapshots/{arg}-{platform}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'test-results/report' }]],
  outputDir: 'test-results/output',
  expect: {
    toHaveScreenshot: { maxDiffPixels: 0, threshold: 0, animations: 'disabled', caret: 'hide' },
  },
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 900, height: 700 },
    deviceScaleFactor: 2,
    locale: 'ru-RU',
    timezoneId: 'UTC',
    colorScheme: 'light',
  },
  projects: [{ name: 'chromium' }],
});
