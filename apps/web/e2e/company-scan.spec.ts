import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// One test for each criterion of docs/features/company-scan.md, with the same name. Criterion 3
// adds a company that is not on the watchlist, so the "writes" projects run this file.

const API = "http://localhost:3001/api";
// Playwright runs in apps/web.
const composeFile = join(process.cwd(), "../../compose.dev.yaml");

function psql(sql: string) {
  execFileSync("docker", ["compose", "-f", composeFile, "exec", "-T", "db", "psql", "-U", "job_search", "-c", sql]);
}

test.describe.configure({ mode: "serial" });

test.afterAll(async ({ request }) => {
  psql("DELETE FROM companies WHERE slug = 'e2e-not-watched'");
  expect((await request.post(`${API}/refresh`)).ok()).toBe(true);
});

test("company-scan 1: copy the scan command", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test read the clipboard.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/companies/kestrel-pay");

  const command = page.getByTestId("scan-command");
  await expect(command.getByTestId("scan-command-text")).toHaveText("/scan kestrel-pay");
  await command.getByRole("button", { name: "Copy" }).click();
  await expect(command.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("/scan kestrel-pay");
});

test("company-scan 2: see the result of a scan", () => {
  test.skip(true, "Claude Code on the Mac runs the scan. The API tests cover the tools that save it.");
});

test("company-scan 3: a company that is not on the watchlist", async ({ page, request }) => {
  psql(
    "INSERT INTO companies (slug, name, on_watchlist) VALUES ('e2e-not-watched', 'E2E Not Watched', false) ON CONFLICT DO NOTHING",
  );
  expect((await request.post(`${API}/refresh`)).ok()).toBe(true);
  await page.goto("/companies/e2e-not-watched");

  await expect(page.getByTestId("company-not-watched")).toBeVisible();
  await expect(page.getByTestId("scan-command")).toHaveCount(0);
});
