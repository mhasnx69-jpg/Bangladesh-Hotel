import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  globalSetup: './tests/browser/server.mjs',
  workers: 1,
  timeout: 120000,
  use: {
    baseURL: 'http://127.0.0.1:3168',
    headless: true,
    actionTimeout: 12000,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  },
  reporter: 'list',
})

