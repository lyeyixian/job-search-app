import { expect, test } from "@playwright/test";

// One test for each criterion of docs/features/promote-a-listing.md, with the same name. The
// fixture vault has a listing with each triage, a closed listing and a promoted listing.

test("promote-a-listing 1: copy the promote command", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test read the clipboard.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/companies/kestrel-pay/listings/payments-platform-engineer-2002");

  const command = page.getByTestId("promote-command");
  const text = "/fit --listing kestrel-pay/payments-platform-engineer-2002";
  await expect(command.getByTestId("promote-command-text")).toHaveText(text);
  await command.getByRole("button", { name: "Copy" }).click();
  await expect(command.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
});

test("promote-a-listing 2: promote a listing with any triage", async ({ page }) => {
  for (const path of [
    "/companies/kestrel-pay/listings/developer-tools-engineer-2003",
    "/companies/orchard-robotics/listings/firmware-engineer-3002",
    "/companies/orchard-robotics/listings/test-engineer-3003",
    "/companies/kestrel-pay/listings/engineering-manager-2005",
  ]) {
    await page.goto(path);
    await expect(page.getByTestId("promote-command")).toBeVisible();
  }
});

test("promote-a-listing 3: a closed listing cannot be promoted", async ({ page }) => {
  await page.goto("/companies/kestrel-pay/listings/site-reliability-engineer-2004");
  await expect(page.getByTestId("fact-state")).toHaveText("Closed");
  await expect(page.getByTestId("promote-command")).toHaveCount(0);
});

test("promote-a-listing 4: find the new application", () => {
  test.skip(true, "Claude Code on the Mac runs the fit analysis. The API tests cover the tools that save it.");
});

test("promote-a-listing 5: a listing that I promoted already", async ({ page }) => {
  await page.goto("/companies/kestrel-pay/listings/software-engineer-2001");
  await expect(page.getByTestId("promote-command")).toHaveCount(0);
  await expect(page.getByTestId("listing-application").getByRole("link")).toBeVisible();
});
