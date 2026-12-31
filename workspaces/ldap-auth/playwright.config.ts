import { defineConfig } from '@playwright/test';

const baseConfig = `${__dirname}/app-config.yaml`;

export default defineConfig({
  timeout: 5 * 60 * 1000, // the first page waits for the development server to compile
  expect: { timeout: 15_000 },
  webServer: process.env.PLAYWRIGHT_URL
    ? []
    : {
        // app only: the backend needs an LDAP server, and the test simulates its answers
        command: `yarn backstage-cli repo start packages/app --config ${baseConfig}`,
        // the development frontend is the last one to be ready; the test waits for the backend on the screen itself
        url: 'http://localhost:3000',
        timeout: 300_000,
        reuseExistingServer: false,
        cwd: __dirname,
      },
  retries: 0,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'e2e-test-report' }],
  ],
  use: {
    baseURL: process.env.PLAYWRIGHT_URL ?? 'http://localhost:3000',
    screenshot: 'on',
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  },
  outputDir: 'node_modules/.cache/e2e-test-results',
  testDir: 'e2e-tests',
  testMatch: '**/*.spec.ts',
});
