import { defineConfig } from '@playwright/test';

// Browser E2E: Playwright Chromium against a live temporary server over a temp copy of
// test/fixture (see e2e/support/fixtures.js). Run with `npm run e2e`, which builds the
// client first. Chromium comes from PLAYWRIGHT_BROWSERS_PATH (preinstalled), or set
// PW_CHROMIUM to a chromium executable.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: {
    browserName: 'chromium',
    trace: 'off',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
});
