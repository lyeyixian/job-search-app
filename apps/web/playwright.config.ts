import { defineConfig, devices } from "@playwright/test";

const WRITES = /(application-board-status|watchlist|company-scan|promote-a-listing|edit-a-resume)\.spec\.ts/;

// Each test runs at a desktop size and a phone size, against both services on the fixture vault.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: WRITES },
    { name: "phone", use: { ...devices["Pixel 7"] }, testIgnore: WRITES },
    // The tests that change data run after all the others, one project at a time and one test at
    // a time, so no other test sees their changes. The scan and fit tests share the one worker.
    {
      name: "desktop-writes",
      use: { ...devices["Desktop Chrome"] },
      testMatch: WRITES,
      workers: 1,
      dependencies: ["desktop", "phone"],
    },
    {
      name: "phone-writes",
      use: { ...devices["Pixel 7"] },
      testMatch: WRITES,
      workers: 1,
      dependencies: ["desktop-writes"],
    },
  ],
  webServer: [
    {
      command: "pnpm --filter @job-search/api dev",
      url: "http://localhost:3001/api/health",
      reuseExistingServer: !process.env.CI,
    },
    {
      // The worker, with a stand-in for the agent. It starts after the API ran the migrations.
      command: "pnpm --filter @job-search/api dev:worker",
      // A `.env.local` cannot switch the tests to the real agent.
      env: { ...process.env, WORKER_AGENT: "fixture" } as Record<string, string>,
      wait: { stdout: /worker ready/ },
      stdout: "pipe",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm --filter @job-search/web dev",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
