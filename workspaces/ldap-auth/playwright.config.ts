import { defineConfig } from '@playwright/test';

const baseConfig = `${__dirname}/app-config.yaml`;

export default defineConfig({
  timeout: 5 * 60 * 1000, // a primeira página espera a compilação do servidor de desenvolvimento
  expect: { timeout: 15_000 },
  webServer: process.env.PLAYWRIGHT_URL
    ? []
    : {
        // só o app: o backend precisa de um servidor LDAP, e o teste simula as respostas dele
        command: `yarn backstage-cli repo start packages/app --config ${baseConfig}`,
        // o front-end de desenvolvimento é o último a ficar pronto; o teste espera o backend pela própria tela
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
