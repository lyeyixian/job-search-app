import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { testStructuredStore } from "../db/test-database.js";
import { VaultStore } from "../vault/store.js";
import { createApp } from "./app.js";
import { CompanyListSchema, CompanySchema } from "./companies.js";
import { ProblemSchema } from "./problem.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

function send(app: ReturnType<typeof createApp>, method: string, path: string, body: unknown) {
  return app.request(`/api${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("the watchlist routes", () => {
  const store = new VaultStore(fixtureVault, testStructuredStore());
  const app = createApp(store);
  beforeAll(async () => {
    await store.load();
  });

  const company = async (slug: string) =>
    CompanySchema.parse(await (await app.request(`/api/companies/${slug}`)).json());

  it("PUT /companies/{company}/watchlist changes the fields that the body names", async () => {
    const response = await send(app, "PUT", "/companies/kestrel-pay/watchlist", {
      mode: "watch",
      recipe: "`location=Remote`",
      needsBrowser: true,
    });

    expect(response.status).toBe(200);
    expect((await company("kestrel-pay")).watchlist).toMatchObject({
      mode: "watch",
      recipe: "`location=Remote`",
      needsBrowser: true,
      board: "https://example.com/kestrel-pay/jobs",
    });
  });

  it("refuses a job board that is not a web address with the code invalid_board", async () => {
    const response = await send(app, "PUT", "/companies/kestrel-pay/watchlist", { board: "the careers page" });

    expect(response.status).toBe(400);
    expect(ProblemSchema.parse(await response.json()).code).toBe("invalid_board");
  });

  it("returns 404 for a company that the market scan does not have", async () => {
    const response = await send(app, "PUT", "/companies/no-such-company/watchlist", { mode: "watch" });

    expect(response.status).toBe(404);
    expect(ProblemSchema.parse(await response.json()).code).toBe("note_not_found");
  });

  it("POST /companies adds a company with the mode active, and it is in the list with no sweep", async () => {
    const response = await send(app, "POST", "/companies", { name: "Acme Labs", board: "https://example.com/acme" });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ slug: "acme-labs", name: "Acme Labs" });
    const list = CompanyListSchema.parse(await (await app.request("/api/companies")).json());
    expect(list.companies.find((entry) => entry.slug === "acme-labs")).toEqual({
      slug: "acme-labs",
      name: "Acme Labs",
      mode: "active",
      lastSwept: null,
      openShortlisted: 0,
      listings: 0,
    });
  });

  it("refuses a second company with the same name with the code company_exists", async () => {
    const response = await send(app, "POST", "/companies", { name: "kestrel pay", board: "" });

    expect(response.status).toBe(409);
    expect(ProblemSchema.parse(await response.json())).toMatchObject({
      code: "company_exists",
      detail: "kestrel pay is already on the watchlist.",
    });
  });

  it("refuses a company with no name with the code invalid_request", async () => {
    const response = await send(app, "POST", "/companies", { name: " " });

    expect(response.status).toBe(400);
    expect(ProblemSchema.parse(await response.json()).code).toBe("invalid_request");
  });
});
