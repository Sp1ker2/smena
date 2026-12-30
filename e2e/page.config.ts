import { defineConfig } from '@playwright/test'

/** The browser version, built by web/page.sh. */
const port = process.env.PORT ?? '8212'
export default defineConfig({
  testDir: '.',
  testMatch: 'page.spec.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: { launchOptions: { args: ['--mute-audio'] }, baseURL: `http://127.0.0.1:${port}`, viewport: { width: 1280, height: 800 }, trace: 'retain-on-failure', channel: process.env.CHANNEL },
  webServer: { command: 'node pages.mjs', url: `http://127.0.0.1:${port}/smena/`, env: { PORT: port }, reuseExistingServer: !process.env.CI },
})
