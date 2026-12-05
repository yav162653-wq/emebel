import { defineConfig, devices } from "@playwright/test";
import {
  assertE2eEnvironment,
  getE2eSettings,
} from "./script/e2e-safety";

assertE2eEnvironment(process.env);
const { appUrl } = getE2eSettings(process.env);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  outputDir: "test-results",
  reporter: process.env.CI
    ? [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : [["list"]],
  use: {
    baseURL: appUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: appUrl,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
