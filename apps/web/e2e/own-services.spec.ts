import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { API_URL, psql } from "./services.mjs";

// These tests cover the test setup, not a criterion of the feature spec. The owner asked that the
// browser tests never read or change an app that already runs. All other tests wait for these.

const MARKER = { slug: "e2e-own-services", name: "E2E Own Services" };

test("own-services 1: Web and the API use the database of the tests", async ({ request }) => {
  psql(`INSERT INTO companies (slug, name) VALUES ('${MARKER.slug}', '${MARKER.name}') ON CONFLICT DO NOTHING`);
  // The Refresh goes to the API of the tests, not through Web. If Web forwards to a different API,
  // that API gets only a GET.
  expect((await request.post(`${API_URL}/api/refresh`)).ok()).toBe(true);

  const { companies } = await (await request.get("/api/companies")).json();

  expect(companies).toContainEqual(expect.objectContaining(MARKER));

  // Here and not in a hook, because a hook also runs for the worker of the other test. If this test
  // fails, no other test sees the company: they do not run, and the run removes the database.
  psql(`DELETE FROM companies WHERE slug = '${MARKER.slug}'`);
  expect((await request.post(`${API_URL}/api/refresh`)).ok()).toBe(true);
});

test("own-services 2: a taken port stops the run", async ({ request }, testInfo) => {
  // This run holds the ports, so a second run finds them taken. Playwright empties the output folder
  // when it starts, so the second run has its own.
  const second = spawnSync(
    "pnpm",
    ["exec", "playwright", "test", "--project=own-services", "-g", "own-services 1", "--output", testInfo.outputPath()],
    { encoding: "utf8" },
  );

  expect(second.status).toBe(1);
  expect(second.stdout + second.stderr).toContain(
    "The browser tests did not start, because these ports are taken: 3100, 3101, 3102.",
  );
  // The second run did not stop or change the services of this run.
  expect((await request.get("/api/health")).ok()).toBe(true);
  psql("SELECT 1");
});
