import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { API_URL, DATABASE_URL, PORTS, WEB_URL } from "./e2e/services.mjs";

const SETUP = /own-services\.spec\.ts/;
const WRITES = /(application-board-status|watchlist|company-scan)\.spec\.ts/;

// Each test runs at a desktop size and a phone size, against services that only these tests use:
// Web and the API on the fixture vault, and an empty database.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // One development server draws every page. With four workers the run takes the same time, and the
  // longest tests get close to their time limit.
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "own-services", testMatch: SETUP },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: [SETUP, WRITES],
      dependencies: ["own-services"],
    },
    { name: "phone", use: { ...devices["Pixel 7"] }, testIgnore: [SETUP, WRITES], dependencies: ["own-services"] },
    // The tests that change data run after all the others, one project at a time and one test at
    // a time, so no other test sees their changes.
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
  // Playwright starts these in this order, waits for each one, and stops them in the reverse order.
  webServer: [
    {
      name: "Setup",
      command: "node e2e/start-database.mjs",
      wait: { stdout: /The database is ready/ },
      // The first run pulls the Postgres image.
      timeout: 120_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
    {
      name: "API",
      command: "pnpm --filter @job-search/api exec tsx src/index.ts",
      url: `${API_URL}/api/health`,
      reuseExistingServer: false,
      // These win over `apps/api/.env.local`, which can name a real vault.
      env: { PORT: String(PORTS.api), DATABASE_URL, VAULT_PATH: join(__dirname, "../../fixtures/vault") },
    },
    {
      name: "Web",
      command: `pnpm exec next dev --port ${PORTS.web}`,
      url: WEB_URL,
      reuseExistingServer: false,
      env: { API_URL },
    },
  ],
});
