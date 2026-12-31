import { defineConfig } from '@playwright/test'

const stories = 'http://127.0.0.1:6127'
const production = 'http://127.0.0.1:6128'

export default defineConfig({
  testDir: './browser',
  forbidOnly: true,
  use: { locale:'ko-KR', timezoneId:'Asia/Seoul', reducedMotion:'reduce' },
  projects: [
    {name:'storybook',testMatch:'**/*.pw.ts',testIgnore:'**/production.pw.ts',use:{baseURL:stories}},
    {name:'production',testMatch:'**/production.pw.ts',use:{baseURL:production}},
  ],
  webServer: [
    {command:'npm run preview -- build/storybook --outDir . --port 6127 --strictPort',url:stories},
    {command:'npm run preview -- dist --outDir . --port 6128 --strictPort',url:production},
  ],
})
