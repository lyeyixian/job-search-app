import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { type APIRequestContext, expect, test } from "@playwright/test";

// One test for each criterion of docs/features/company-scan.md, with the same name. The dev worker
// runs a stand-in for the agent, and the recipe of a company picks the result of its scan. The tests
// change the database of the dev API, so the "writes" projects run them after all other tests.

const API = "http://localhost:3001/api";
// A company that a test adds has a slug that starts with this, so that the cleanup finds it.
const PREFIX = "E2E Scan";
// Playwright runs in apps/web.
const composeFile = join(process.cwd(), "../../compose.dev.yaml");

test.describe.configure({ mode: "serial" });

function psql(sql: string) {
  execFileSync("docker", ["compose", "-f", composeFile, "exec", "-T", "db", "psql", "-U", "job_search", "-c", sql]);
}

test.afterAll(async ({ request }) => {
  // The app cannot remove a company, so the cleanup removes it in the database and loads again.
  psql(`
    DELETE FROM jobs WHERE id IN (SELECT job_id FROM job_steps WHERE company LIKE 'e2e-scan%');
    DELETE FROM listings WHERE company LIKE 'e2e-scan%';
    DELETE FROM listing_index_rows WHERE company LIKE 'e2e-scan%';
    DELETE FROM sweeps WHERE company LIKE 'e2e-scan%';
    DELETE FROM companies WHERE slug LIKE 'e2e-scan%';
  `);
  expect((await request.post(`${API}/refresh`)).ok()).toBe(true);
});

/** Adds a company to the watchlist, and returns its slug. */
async function addCompany(
  request: APIRequestContext,
  name: string,
  fields: { recipe?: string; needsBrowser?: boolean } = {},
): Promise<string> {
  const response = await request.post(`${API}/companies`, {
    data: { name: `${PREFIX} ${name}`, board: "https://example.com/e2e/jobs", ...fields },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).slug;
}

/** Today as the page shows a day. The stand-in agent sweeps on the local day. */
function todayLabel(): string {
  const local = new Date().toLocaleDateString("en-CA");
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${local}T00:00:00Z`),
  );
}

const scanNow = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Scan now" });

test("company-scan 1: start a scan", async ({ page, request }, testInfo) => {
  const slug = await addCompany(request, `start ${testInfo.project.name}`, { recipe: "e2e:slow" });
  await page.goto(`/companies/${slug}`);
  await scanNow(page).click();

  await expect(page.getByTestId("scan-state")).toHaveText(/^(Waiting|Scanning)$/);
  await expect(scanNow(page)).toHaveCount(0);
  await expect(page.getByTestId("scan-state")).toHaveText("Done", { timeout: 20_000 });
});

test("company-scan 2: watch a scan as it runs", async ({ page, request }, testInfo) => {
  const slug = await addCompany(request, `watch ${testInfo.project.name}`, { recipe: "e2e:slow" });
  await page.goto(`/companies/${slug}`);
  await scanNow(page).click();

  await expect(page.getByTestId("scan-state")).toHaveText("Scanning");
  await expect(page.getByTestId("scan-minutes")).toHaveText("0 minutes");
  await expect(page.getByTestId("scan-state")).toHaveText("Done", { timeout: 20_000 });
});

test("company-scan 3: see the result of a scan", async ({ page, request }, testInfo) => {
  const slug = await addCompany(request, `result ${testInfo.project.name}`, { recipe: "e2e" });
  await page.goto(`/companies/${slug}`);
  await expect(page.getByTestId("listing-row")).toHaveCount(0);
  await scanNow(page).click();

  await expect(page.getByTestId("scan-state")).toHaveText("Done", { timeout: 20_000 });
  await expect(page.getByTestId("scan-counts")).toHaveText("2 in scope, 2 new, 0 closed");
  await expect(page.getByTestId("scan-cost")).toHaveText("$0.31, 0 minutes");
  await expect(page.getByTestId("listing-row")).toHaveCount(2);
  await expect(page.getByTestId("company-sweeps").getByRole("listitem").first()).toHaveText(todayLabel());
});

test("company-scan 4: leave a scan and come back", async ({ page, request }, testInfo) => {
  const slug = await addCompany(request, `leave ${testInfo.project.name}`, { recipe: "e2e:slow" });
  await page.goto(`/companies/${slug}`);
  await scanNow(page).click();
  await expect(page.getByTestId("scan-state")).toHaveText("Scanning");

  await page.goto("/companies");
  await page.goto(`/companies/${slug}`);
  await expect(page.getByTestId("scan-state")).toHaveText("Scanning");
  await expect(page.getByTestId("scan-minutes")).toHaveText("0 minutes");

  await expect(page.getByTestId("scan-state")).toHaveText("Done", { timeout: 20_000 });
  await page.reload();
  await expect(page.getByTestId("scan-state")).toHaveText("Done");
  await expect(page.getByTestId("scan-counts")).toHaveText("2 in scope, 2 new, 0 closed");
});

test("company-scan 5: a scan that stops at a limit", async ({ page, request }, testInfo) => {
  const slug = await addCompany(request, `limit ${testInfo.project.name}`, { recipe: "e2e:limit" });
  await page.goto(`/companies/${slug}`);
  await scanNow(page).click();

  await expect(page.getByTestId("scan-state")).toHaveText("Stopped at a limit", { timeout: 20_000 });
  await expect(page.getByTestId("scan-limit")).toHaveText("The scan reached 60 turns.");
  await expect(page.getByTestId("listing-row")).toHaveCount(1);
  await expect(scanNow(page)).toBeVisible();

  // The next scan keeps the listing that the first scan triaged and adds the rest.
  expect((await request.put(`${API}/companies/${slug}/watchlist`, { data: { recipe: "e2e" } })).ok()).toBe(true);
  await page.reload();
  await scanNow(page).click();
  await expect(page.getByTestId("scan-state")).toHaveText("Done", { timeout: 20_000 });
  await expect(page.getByTestId("scan-counts")).toHaveText("2 in scope, 1 new, 0 closed");
  await expect(page.getByTestId("listing-row")).toHaveCount(2);
});

test("company-scan 6: a scan that fails", async ({ page, request }, testInfo) => {
  const slug = await addCompany(request, `fail ${testInfo.project.name}`, { recipe: "e2e:fail" });
  await page.goto(`/companies/${slug}`);
  await scanNow(page).click();

  await expect(page.getByTestId("scan-state")).toHaveText("Failed", { timeout: 20_000 });
  await expect(page.getByTestId("scan-reason")).toHaveText("The job board did not answer.");
  await expect(page.getByTestId("listing-row")).toHaveCount(1);
  await expect(scanNow(page)).toBeVisible();
});

test("company-scan 7: a job board that needs a browser", async ({ page, request }, testInfo) => {
  const slug = await addCompany(request, `browser ${testInfo.project.name}`, { needsBrowser: true });
  await page.goto(`/companies/${slug}`);

  await expect(page.getByTestId("scan-needs-browser")).toHaveText("Scan this job board from Claude Code on your Mac.");
  await expect(scanNow(page)).toHaveCount(0);
});
