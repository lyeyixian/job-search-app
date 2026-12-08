import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

// One test for each criterion of docs/features/watchlist.md, with the same name. They change the
// database of the dev API, so the "writes" projects run them one at a time after all other tests.
// Each test puts the watchlist back.

const API = "http://localhost:3001/api";
const KESTREL = {
  board: "https://example.com/kestrel-pay/jobs",
  recipe: "`location=Singapore`",
  rendering: "plain fetch",
  needsBrowser: false,
  notes: "none",
  pay: "not known",
  remote: "sg office",
  mode: "active",
};
// A company that a test adds has a name that starts with this, so that the cleanup finds it.
const ADDED = "E2E Added";
// Playwright runs in apps/web.
const composeFile = join(process.cwd(), "../../compose.dev.yaml");

test.describe.configure({ mode: "serial" });

test.afterEach(async ({ request }) => {
  expect((await request.put(`${API}/companies/kestrel-pay/watchlist`, { data: KESTREL })).ok()).toBe(true);
});

test.afterAll(async ({ request }) => {
  // The app cannot remove a company, so the cleanup removes it in the database and loads again.
  execFileSync("docker", [
    "compose",
    "-f",
    composeFile,
    "exec",
    "-T",
    "db",
    "psql",
    "-U",
    "job_search",
    "-c",
    "DELETE FROM companies WHERE slug LIKE 'e2e-added%'",
  ]);
  expect((await request.post(`${API}/refresh`)).ok()).toBe(true);
});

const form = (page: Page) => page.getByTestId("watchlist-form");

test("watchlist 1: edit the watchlist of a company", async ({ page }) => {
  await page.goto("/companies/kestrel-pay");
  await page.getByRole("button", { name: "Edit watchlist" }).click();

  await expect(form(page).getByLabel("Job board")).toHaveValue(KESTREL.board);
  await expect(form(page).getByLabel("Recipe")).toHaveValue(KESTREL.recipe);
  await expect(form(page).getByLabel("Rendering")).toHaveValue(KESTREL.rendering);
  await expect(form(page).getByLabel("Needs a browser")).not.toBeChecked();
  await expect(form(page).getByLabel("Notes")).toHaveValue(KESTREL.notes);
  await expect(form(page).getByLabel("Pay")).toHaveValue(KESTREL.pay);
  await expect(form(page).getByLabel("Remote work")).toHaveValue(KESTREL.remote);
  await expect(form(page).getByLabel("Mode")).toHaveValue("active");

  await form(page).getByLabel("Pay").fill("About SGD 150K");
  await form(page).getByLabel("Mode").selectOption({ label: "Don't scan" });
  await form(page).getByRole("button", { name: "Save" }).click();

  await expect(form(page)).toBeHidden();
  await expect(page.getByTestId("watchlist-pay")).toHaveText("About SGD 150K");
  await expect(page.getByTestId("watchlist-mode")).toHaveText("Don't scan");
  await page.reload();
  await expect(page.getByTestId("watchlist-pay")).toHaveText("About SGD 150K");
});

test("watchlist 2: stop an edit", async ({ page }) => {
  await page.goto("/companies/kestrel-pay");
  await page.getByRole("button", { name: "Edit watchlist" }).click();
  await form(page).getByLabel("Pay").fill("About SGD 999K");
  await form(page).getByRole("button", { name: "Cancel" }).click();

  await expect(form(page)).toBeHidden();
  await expect(page.getByTestId("watchlist-pay")).toHaveText("not known");
  await page.getByRole("button", { name: "Edit watchlist" }).click();
  await expect(form(page).getByLabel("Pay")).toHaveValue("not known");
});

test("watchlist 3: a job board that is not a web address", async ({ page }) => {
  await page.goto("/companies/kestrel-pay");
  await page.getByRole("button", { name: "Edit watchlist" }).click();
  await form(page).getByLabel("Job board").fill("the careers page");
  await form(page).getByLabel("Pay").fill("About SGD 150K");
  await form(page).getByRole("button", { name: "Save" }).click();

  await expect(page.getByTestId("watchlist-board-error")).toHaveText("The job board must be a web address.");
  await expect(form(page).getByLabel("Job board")).toHaveValue("the careers page");
  await expect(form(page).getByLabel("Pay")).toHaveValue("About SGD 150K");
  await page.reload();
  await expect(page.getByTestId("watchlist-pay")).toHaveText("not known");
});

test("watchlist 4: add a company", async ({ page }, testInfo) => {
  const name = `${ADDED} ${testInfo.project.name}`;
  await page.goto("/companies");
  await page.getByRole("button", { name: "Add a company" }).click();
  const add = page.getByTestId("add-company-form");
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Job board").fill("https://example.com/added/jobs");
  await add.getByRole("button", { name: "Save" }).click();

  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByTestId("watchlist-mode")).toHaveText("Scan");
  await expect(page.getByTestId("watchlist-board").getByRole("link")).toHaveAttribute(
    "href",
    "https://example.com/added/jobs",
  );
  await expect(page.getByTestId("listing-row")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Scan now" })).toBeVisible();
});

test("watchlist 5: a company that is already on the watchlist", async ({ page }) => {
  await page.goto("/companies");
  await page.getByRole("button", { name: "Add a company" }).click();
  const add = page.getByTestId("add-company-form");
  await add.getByLabel("Name").fill("Kestrel Pay");
  await add.getByLabel("Job board").fill("https://example.com/other");
  await add.getByRole("button", { name: "Save" }).click();

  await expect(page.getByTestId("watchlist-name-error")).toHaveText("Kestrel Pay is already on the watchlist.");
  await expect(add.getByLabel("Name")).toHaveValue("Kestrel Pay");
  await expect(add.getByLabel("Job board")).toHaveValue("https://example.com/other");
});

test("watchlist 6: see what a scan learned about a job board", async ({ page, request }) => {
  // A scan saves what it learns through the MCP tool `update_watchlist`.
  const response = await request.post(`${API}/mcp`, {
    headers: { Accept: "application/json, text/event-stream" },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "update_watchlist",
        arguments: { company: "kestrel-pay", recipe: "`location=Singapore&team=payments`", rendering: "JSON API" },
      },
    },
  });
  expect(response.ok()).toBe(true);

  await page.goto("/companies/kestrel-pay");
  await page.getByRole("button", { name: "Edit watchlist" }).click();
  await expect(form(page).getByLabel("Recipe")).toHaveValue("`location=Singapore&team=payments`");
  await expect(form(page).getByLabel("Rendering")).toHaveValue("JSON API");
});
