import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir:'./e2e', workers:1, timeout:45000,
  outputDir:'../reports/playwright-results',
  reporter:[['list'],['html',{outputFolder:'../reports/playwright-html',open:'never'}]],
  use:{ baseURL:process.env.PLAYWRIGHT_BASE_URL??'http://127.0.0.1:3000',screenshot:'only-on-failure',trace:'retain-on-failure',
    launchOptions:process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{} },
  projects:[{name:'desktop',use:{...devices['Desktop Chrome']}}]
});
