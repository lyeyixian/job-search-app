import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

// One test for each criterion of docs/features/promote-a-listing.md, with the same name. The dev
// worker runs a stand-in for the agent, and the recipe of the company picks the result of the fit
// analysis. The tests change the database of the dev API, so the "writes" projects run them after
// all other tests.

const API = "http://localhost:3001/api";
// A company that a test adds has a name that starts with this, so that the cleanup finds it.
const PREFIX = "E2E Fit";
// Playwright runs in apps/web.
const composeFile = join(process.cwd(), "../../compose.dev.yaml");

test.describe.configure({ mode: "serial" });

function psql(sql: string) {
  execFileSync("docker", ["compose", "-f", composeFile, "exec", "-T", "db", "psql", "-U", "job_search", "-c", sql]);
}

test.afterAll(async ({ request }) => {
  // The app cannot remove a company or an application, so the cleanup removes them in the
  // database and loads again.
  psql(`
    DELETE FROM applications WHERE slug LIKE 'e2e-fit%';
    DELETE FROM jobs WHERE id IN (SELECT job_id FROM job_steps WHERE company LIKE 'e2e-fit%');
    DELETE FROM listings WHERE company LIKE 'e2e-fit%';
    DELETE FROM listing_index_rows WHERE company LIKE 'e2e-fit%';
    DELETE FROM companies WHERE slug LIKE 'e2e-fit%';
  `);
  expect((await request.post(`${API}/refresh`)).ok()).toBe(true);
});

type Made = { triage?: "shortlist" | "maybe" | "reject"; state?: "open" | "closed" | "unknown" };

/**
 * Adds a company with one listing for each entry of `listings`, and returns the slug of the
 * company. A scan of the app cannot make a listing with a given triage or state, so the listings
 * go into the database with `psql`.
 */
async function addListings(
  request: APIRequestContext,
  name: string,
  recipe: string,
  listings: Made[] = [{}],
): Promise<string> {
  const response = await request.post(`${API}/companies`, {
    data: { name: `${PREFIX} ${name}`, board: "https://example.com/e2e/jobs", recipe },
  });
  expect(response.status()).toBe(201);
  const company: string = (await response.json()).slug;
  const values = listings.map(({ triage = "maybe", state = "open" }, n) => ({ slug: `role-${n}`, triage, state }));
  psql(`
    INSERT INTO listings (company, slug, frontmatter, body) VALUES ${values
      .map(
        ({ slug }) =>
          `('${company}', '${slug}', '{"type": "listing", "title": "Backend Engineer", "first-seen": "2026-12-01"}', '# Backend Engineer\n\nBuild the services.')`,
      )
      .join(", ")};
    INSERT INTO listing_index_rows (company, position, company_name, slug, title, level, triage, reason, first_seen, last_seen, state)
    VALUES ${values
      .map(
        ({ slug, triage, state }, n) =>
          `('${company}', ${100_000 + n}, '${PREFIX} ${name}', '${slug}', 'Backend Engineer', 'Mid', '${triage}', 'A listing of the browser tests', '2026-12-01', '2026-12-01', '${state}')`,
      )
      .join(", ")};
  `);
  expect((await request.post(`${API}/refresh`)).ok()).toBe(true);
  return company;
}

const createApplication = (page: Page) => page.getByRole("button", { name: "Create application" });
const listingPage = (company: string, n = 0) => `/companies/${company}/listings/role-${n}`;
const applicationOf = (company: string, n = 0) => `${company}-role-${n}`;

test("promote-a-listing 1: start a fit analysis", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `start ${testInfo.project.name}`, "e2e:slow");
  await page.goto(listingPage(company));
  await createApplication(page).click();

  await expect(page.getByTestId("fit-state")).toHaveText(/^(Waiting|Analyzing)$/);
  await expect(createApplication(page)).toHaveCount(0);
  await expect(page.getByTestId("fit-state")).toHaveText("Done", { timeout: 20_000 });
});

test("promote-a-listing 2: promote a listing with any triage", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `triage ${testInfo.project.name}`, "e2e", [
    { triage: "shortlist" },
    { triage: "maybe" },
    { triage: "reject" },
    { triage: "reject", state: "unknown" },
  ]);
  for (const n of [0, 1, 2, 3]) {
    await page.goto(listingPage(company, n));
    await expect(createApplication(page)).toBeVisible();
  }
});

test("promote-a-listing 3: a closed listing cannot be promoted", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `closed ${testInfo.project.name}`, "e2e", [{ state: "closed" }]);
  await page.goto(listingPage(company));

  await expect(page.getByTestId("listing-not-open")).toBeVisible();
  await expect(createApplication(page)).toHaveCount(0);
});

test("promote-a-listing 4: watch a fit analysis as it runs", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `watch ${testInfo.project.name}`, "e2e:slow");
  await page.goto(listingPage(company));
  await createApplication(page).click();

  await expect(page.getByTestId("fit-state")).toHaveText("Analyzing");
  await expect(page.getByTestId("fit-minutes")).toHaveText("0 minutes");
  await expect(page.getByTestId("fit-state")).toHaveText("Done", { timeout: 20_000 });
});

test("promote-a-listing 5: see the result of a fit analysis", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `result ${testInfo.project.name}`, "e2e");
  await page.goto(listingPage(company));
  await createApplication(page).click();

  await expect(page.getByTestId("fit-state")).toHaveText("Done", { timeout: 20_000 });
  await expect(page.getByTestId("fit-result")).toHaveText("Stretch, Aligned");
  await expect(page.getByTestId("fit-cost")).toHaveText("$1.42, 0 minutes");
  await expect(createApplication(page)).toHaveCount(0);
  await expect(page.getByTestId("listing-application").getByRole("link")).toHaveAttribute(
    "href",
    `/applications/${applicationOf(company)}`,
  );
});

test("promote-a-listing 6: find the new application", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `find ${testInfo.project.name}`, "e2e");
  await page.goto(listingPage(company));
  await createApplication(page).click();
  await expect(page.getByTestId("fit-state")).toHaveText("Done", { timeout: 20_000 });

  await page.goto("/");
  await expect(
    page
      .getByTestId("column-analyzed")
      .locator(`[data-testid="application-card"][data-slug="${applicationOf(company)}"]`),
  ).toBeVisible();
  await page.goto(`/applications/${applicationOf(company)}`);
  await expect(page.getByTestId("fact-verdict")).toHaveText("Stretch");
  await expect(page.getByTestId("requirement").filter({ hasText: "Backend services" })).toBeVisible();
  await page.getByRole("tab", { name: "Posting" }).click();
  await expect(page.getByText("Build the services.")).toBeVisible();
});

test("promote-a-listing 7: leave a fit analysis and come back", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `leave ${testInfo.project.name}`, "e2e:slow");
  await page.goto(listingPage(company));
  await createApplication(page).click();
  await expect(page.getByTestId("fit-state")).toHaveText("Analyzing");

  await page.goto(`/companies/${company}`);
  await page.goto(listingPage(company));
  await expect(page.getByTestId("fit-state")).toHaveText("Analyzing");
  await expect(page.getByTestId("fit-minutes")).toHaveText("0 minutes");

  await expect(page.getByTestId("fit-state")).toHaveText("Done", { timeout: 20_000 });
  await page.reload();
  await expect(page.getByTestId("fit-state")).toHaveText("Done");
  await expect(page.getByTestId("fit-result")).toHaveText("Stretch, Aligned");
});

test("promote-a-listing 8: a fit analysis that stops at a limit", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `limit ${testInfo.project.name}`, "e2e:limit");
  await page.goto(listingPage(company));
  await createApplication(page).click();

  await expect(page.getByTestId("fit-state")).toHaveText("Stopped at a limit", { timeout: 20_000 });
  await expect(page.getByTestId("fit-limit")).toHaveText("The fit analysis reached 100 turns.");
  await expect(createApplication(page)).toBeVisible();
  expect((await request.get(`${API}/applications/${applicationOf(company)}`)).status()).toBe(404);
});

test("promote-a-listing 9: a fit analysis that fails", async ({ page, request }, testInfo) => {
  const company = await addListings(request, `fail ${testInfo.project.name}`, "e2e:fail");
  await page.goto(listingPage(company));
  await createApplication(page).click();

  await expect(page.getByTestId("fit-state")).toHaveText("Failed", { timeout: 20_000 });
  await expect(page.getByTestId("fit-reason")).toHaveText("The fit analysis could not finish.");
  await expect(createApplication(page)).toBeVisible();
  expect((await request.get(`${API}/applications/${applicationOf(company)}`)).status()).toBe(404);
});

test("promote-a-listing 10: a listing that I promoted already", async ({ page }) => {
  // A listing of the fixture vault that has an application.
  await page.goto("/companies/example-co/listings/backend-engineer-1001");

  await expect(page.getByTestId("listing-application").getByRole("link")).toBeVisible();
  await expect(createApplication(page)).toHaveCount(0);
});
