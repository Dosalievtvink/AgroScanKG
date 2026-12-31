import { defineConfig, devices } from "@playwright/test";

const externalUrl = process.env.PLAYWRIGHT_BASE_URL;
const localUrl = "http://127.0.0.1:3110";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: externalUrl ?? localUrl,
    channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: externalUrl
    ? undefined
    : {
        command: "npm run dev -- --hostname 127.0.0.1 --port 3110",
        url: `${localUrl}/login`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
