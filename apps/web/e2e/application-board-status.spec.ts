import { expect, type Locator, type Page, test } from "@playwright/test";

// The criteria of docs/features/application-board.md that change a status, one test each, with
// the same name. They change the database of the dev API, so the "writes" projects run them one
// at a time after all other tests, and each test puts the status back.

const API = "http://localhost:3001/api";
const SLUG = "example-co-platform-engineer"; // `analyzed` in the fixture vault

const column = (page: Page, status: string) => page.getByTestId(`column-${status}`);
const card = (scope: Page | Locator, slug: string) =>
  scope.locator(`[data-testid="application-card"][data-slug="${slug}"]`);
const statusMenu = (page: Page, slug: string) =>
  page.locator(`[data-testid="board-card"][data-slug="${slug}"]`).getByTestId("card-status");

test.describe.configure({ mode: "serial" });

test.afterEach(async ({ request }) => {
  const response = await request.put(`${API}/applications/${SLUG}/status`, { data: { status: "analyzed" } });
  expect(response.ok()).toBe(true);
});

test("application-board 10: drag a card to change its status", async ({ page, isMobile }) => {
  test.skip(isMobile, "On a phone the status menu changes the status. Criterion 11 covers it.");
  await page.goto("/applications");
  await expect(column(page, "analyzed").getByTestId("count")).toHaveText("7");

  await card(column(page, "analyzed"), SLUG).dragTo(column(page, "applied"));

  await expect(card(column(page, "applied"), SLUG)).toBeVisible();
  await expect(column(page, "analyzed").getByTestId("count")).toHaveText("6");
  await expect(column(page, "applied").getByTestId("count")).toHaveText("3");

  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
  await expect(card(column(page, "applied"), SLUG)).toBeVisible();
  await page.reload();
  await expect(card(column(page, "applied"), SLUG)).toBeVisible();
});

test("application-board 11: change the status from the menu of a card", async ({ page }) => {
  await page.goto("/applications");

  await statusMenu(page, SLUG).selectOption("interviewing");
  await expect(card(column(page, "interviewing"), SLUG)).toBeVisible();
  await expect(column(page, "interviewing").getByTestId("count")).toHaveText("2");

  // A finished status has no column. The card goes to the closed group.
  await statusMenu(page, SLUG).selectOption("dropped");
  await expect(page.getByTestId("finished-count-dropped")).toHaveText(/Dropped\s*2/);
  await page.getByTestId("finished-group").locator("summary").click();
  await expect(card(page.getByTestId("group-dropped"), SLUG)).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("finished-count-dropped")).toHaveText(/Dropped\s*2/);
});

test("application-board 12: a change that the app cannot save", async ({ page }) => {
  await page.route(`**/api/applications/${SLUG}/status`, (route) => route.abort());
  await page.goto("/applications");

  await statusMenu(page, SLUG).selectOption("applied");

  await expect(page.getByTestId("status-failed")).toHaveText("The status did not change. The API cannot be reached.");
  await expect(card(column(page, "analyzed"), SLUG)).toBeVisible();
  await expect(card(column(page, "applied"), SLUG)).toHaveCount(0);
});
