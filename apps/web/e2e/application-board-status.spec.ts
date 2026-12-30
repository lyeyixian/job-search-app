import { expect, type Locator, type Page, test } from "@playwright/test";
import { API_URL } from "./services.mjs";

// The criteria of docs/features/application-board.md that change a status, one test each, with
// the same name. They change the database of the tests, so the "writes" projects run them one
// at a time after all other tests, and each test puts the status back.

const SLUG = "example-co-platform-engineer"; // `analyzed` in the fixture vault

const column = (page: Page, status: string) => page.getByTestId(`column-${status}`);
const card = (scope: Page | Locator, slug: string) =>
  scope.locator(`[data-testid="application-card"][data-slug="${slug}"]`);
const statusMenu = (page: Page, slug: string) =>
  page.locator(`[data-testid="board-card"][data-slug="${slug}"]`).getByTestId("card-status");

test.describe.configure({ mode: "serial" });

test.afterEach(async ({ request }) => {
  const response = await request.put(`${API_URL}/api/applications/${SLUG}/status`, { data: { status: "analyzed" } });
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

test("application-board 13: see a card move", async ({ page, isMobile }) => {
  await page.goto("/applications");
  const boardCard = page.locator(`[data-testid="board-card"][data-slug="${SLUG}"]`);
  const moving = () => boardCard.evaluate((element) => element.getAnimations().length > 0);
  // Call this before the change. It looks at each frame, because the card moves for only 320 ms and
  // `expect.poll` waits longer than that between two looks.
  const seeMove = () =>
    page.waitForFunction(
      (slug) => document.querySelector(`[data-testid="board-card"][data-slug="${slug}"]`)?.getAnimations().length,
      SLUG,
      { timeout: 10_000 },
    );
  // The drag events need React to be listening.
  await expect
    .poll(() => boardCard.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactProps"))))
    .toBe(true);

  if (!isMobile) {
    // The drag in steps, so the test can look at the board in the middle of it.
    const transfer = await page.evaluateHandle(() => new DataTransfer());
    await boardCard.dispatchEvent("dragstart", { dataTransfer: transfer });
    await column(page, "applied").dispatchEvent("dragover", { dataTransfer: transfer });
    await expect(boardCard).toHaveAttribute("data-dragging", "");
    await expect(column(page, "applied")).toHaveAttribute("data-drop-target", "");
    await expect(boardCard).toHaveCSS("opacity", "0.4");

    const move = seeMove();
    await column(page, "applied").dispatchEvent("drop", { dataTransfer: transfer });
    await move;
    await expect(card(column(page, "applied"), SLUG)).toBeVisible();
    await expect(column(page, "applied")).not.toHaveAttribute("data-drop-target");
  } else {
    const move = seeMove();
    await statusMenu(page, SLUG).selectOption("applied");
    await move;
    await expect(card(column(page, "applied"), SLUG)).toBeVisible();
  }

  // With reduced motion the card goes to its column with no slide.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await statusMenu(page, SLUG).selectOption("interviewing");
  await expect(card(column(page, "interviewing"), SLUG)).toBeVisible();
  expect(await moving()).toBe(false);
});
