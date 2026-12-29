import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:6127'

export default defineConfig({
  testDir: './browser',
  testMatch: '**/*.pw.ts',
  forbidOnly: true,
  use: { baseURL, locale:'ko-KR', timezoneId:'Asia/Seoul', reducedMotion:'reduce' },
  webServer: {
    command: 'npm run preview -- --outDir build/storybook --port 6127 --strictPort',
    url: baseURL,
  },
})
