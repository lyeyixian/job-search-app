import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { testStructuredStore } from "../db/test-database.js";
import { VaultStore } from "../vault/store.js";
import { createApp } from "./app.js";
import { ApplicationListSchema, ApplicationSummarySchema } from "./applications.js";
import { ProblemSchema } from "./problem.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

function putStatus(app: ReturnType<typeof createApp>, slug: string, body: unknown) {
  return app.request(`/api/applications/${slug}/status`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PUT /api/applications/{slug}/status", () => {
  const store = new VaultStore(fixtureVault, testStructuredStore());
  const app = createApp(store);
  beforeAll(async () => {
    await store.load();
  });

  it("returns 200 and the application with the new status", async () => {
    const response = await putStatus(app, "example-co-platform-engineer", { status: "applied" });

    expect(response.status).toBe(200);
    expect(ApplicationSummarySchema.parse(await response.json()).status).toBe("applied");
  });

  it("shows the new status in the list at once, and after the next load", async () => {
    await putStatus(app, "example-co-platform-engineer", { status: "interviewing" });
    const statusOf = async () => {
      const body = ApplicationListSchema.parse(await (await app.request("/api/applications")).json());
      return body.applications.find((application) => application.slug === "example-co-platform-engineer")?.status;
    };

    expect(await statusOf()).toBe("interviewing");
    await store.load();
    expect(await statusOf()).toBe("interviewing");
  });

  it("returns 404 with the code note_not_found for a slug that no application has", async () => {
    const response = await putStatus(app, "no-such-application", { status: "applied" });

    expect(response.status).toBe(404);
    expect(ProblemSchema.parse(await response.json()).code).toBe("note_not_found");
  });

  it("returns 400 with the code invalid_request for a status that the vault does not permit", async () => {
    const response = await putStatus(app, "example-co-platform-engineer", { status: "phoned" });

    expect(response.status).toBe(400);
    expect(ProblemSchema.parse(await response.json()).code).toBe("invalid_request");
  });

  it("returns 503 with the code index_not_ready before the first load", async () => {
    const empty = createApp(new VaultStore(fixtureVault, testStructuredStore()));
    const response = await putStatus(empty, "example-co-platform-engineer", { status: "applied" });

    expect(response.status).toBe(503);
    expect(ProblemSchema.parse(await response.json()).code).toBe("index_not_ready");
  });
});
