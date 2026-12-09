import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { loadVault, type VaultIndex } from "../vault/load.js";
import { VaultStore } from "../vault/store.js";
import type { ApplicationRecord, FitTables } from "../vault/structured.js";
import type { Database } from "./client.js";
import { applications } from "./schema.js";
import { PostgresStructuredStore } from "./structured.js";
import { testDatabase } from "./test-database.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

describe("PostgresStructuredStore", () => {
  let index: VaultIndex;
  let store: PostgresStructuredStore;
  let db: Database;
  beforeAll(async () => {
    index = await loadVault(fixtureVault);
    db = await testDatabase();
    store = new PostgresStructuredStore(db);
  });

  it("reads back the structured data of the fixture vault as it saved it", async () => {
    await store.save(index.structured);
    const loaded = await store.load();

    expect(loaded.applications).toEqual(index.structured.applications);
    // Only a fit analysis with at least one row has rows in the database.
    const withRows = new Map(
      [...index.structured.fitTables].filter(([, t]) => t.requirements.length > 0 || t.gaps.length > 0),
    );
    expect(loaded.fitTables).toEqual(withRows);
    expect(loaded.indexRows).toEqual(index.structured.indexRows);
    const withSweeps = new Map([...index.structured.sweeps].filter(([, days]) => days.length > 0));
    expect(loaded.sweeps).toEqual(withSweeps);
  });

  it("imports the applications one time, and then owns them", async () => {
    await store.save(index.structured);
    await store.save({ ...index.structured, applications: new Map(), fitTables: new Map() });
    const loaded = await store.load();

    expect(loaded.applications).toEqual(index.structured.applications);
    expect(loaded.fitTables.size).toBeGreaterThan(0);
    expect(loaded.indexRows).toEqual(index.structured.indexRows);
  });

  it("keeps the old rows if the import fails", async () => {
    // A database from before the import has the rows of the applications with no note.
    await db.delete(applications);
    const broken = new Map(index.structured.applications);
    const first = [...broken.values()][0];
    if (!first) throw new Error("the fixture vault has no application");
    // A status that the enum does not permit makes the insert fail.
    broken.set("broken", { ...first, slug: "broken", fields: { ...first.fields, status: "lost" as never } });

    await expect(store.save({ ...index.structured, applications: broken })).rejects.toThrow();
    expect((await store.load()).applications.size).toBe(0);
    await store.save(index.structured);
    expect((await store.load()).applications).toEqual(index.structured.applications);
  });
});

describe("a save of one application", () => {
  let index: VaultIndex;
  let store: PostgresStructuredStore;
  beforeAll(async () => {
    index = await loadVault(fixtureVault);
    store = new PostgresStructuredStore(await testDatabase());
    await store.save(index.structured);
  });

  const record = (slug: string, change: Partial<ApplicationRecord["fields"]> = {}): ApplicationRecord => ({
    slug,
    fields: {
      company: "Example Co",
      title: "Saved Engineer",
      region: "sg",
      status: "analyzed",
      captured: "2026-12-09",
      verdict: "stretch",
      direction: "aligned",
      url: null,
      "source-listing": null,
      analyzed: "2026-12-09",
      ...change,
    },
    warnings: [],
    detailWarnings: [],
    body: "The posting.\n\n## Fit analysis\n\nThe analysis.\n",
  });
  const tables: FitTables = {
    requirements: [
      { requirement: "Go", kind: "must-have", kindNote: null, firmness: "firm", grade: "met", evidence: "x" },
    ],
    gaps: [{ kind: "must-have", requirement: "Go", grade: "partial", action: "learning", text: "Build one." }],
  };

  it("adds a new application with its note and its fit tables", async () => {
    expect(await store.saveApplication(record("example-co-saved-engineer"), tables)).toBe(true);
    const loaded = await store.load();

    expect(loaded.applications.get("example-co-saved-engineer")).toEqual(record("example-co-saved-engineer"));
    expect(loaded.fitTables.get("example-co-saved-engineer")).toEqual(tables);
    expect(loaded.applications.size).toBe(index.structured.applications.size + 1);
  });

  it("replaces an application and keeps its status", async () => {
    await store.saveApplication(record("example-co-again"), tables);
    await store.setStatus("example-co-again", "applied");
    await store.saveApplication(record("example-co-again", { verdict: "good-fit" }), null);
    const loaded = await store.load();

    expect(loaded.applications.get("example-co-again")?.fields).toMatchObject({
      status: "applied",
      verdict: "good-fit",
    });
    expect(loaded.fitTables.has("example-co-again")).toBe(false);
  });

  it("links the source listing to the application", async () => {
    const [row] = index.structured.indexRows.filter((r) => r.application === null);
    if (!row) throw new Error("the fixture vault has no listing with no application");
    const source = `${row.company}/${row.slug}`;
    expect(await store.saveApplication(record("example-co-promoted", { "source-listing": source }), tables)).toBe(true);
    const loaded = await store.load();

    expect(loaded.indexRows.find((r) => r.company === row.company && r.slug === row.slug)?.application).toBe(
      "example-co-promoted",
    );
  });

  it("saves nothing for a source listing that does not exist", async () => {
    const saved = await store.saveApplication(
      record("example-co-lost", { "source-listing": "example-co/no-such-listing" }),
      tables,
    );

    expect(saved).toBe(false);
    expect((await store.load()).applications.has("example-co-lost")).toBe(false);
  });
});

describe("the status of an application", () => {
  let index: VaultIndex;
  let store: PostgresStructuredStore;
  beforeAll(async () => {
    index = await loadVault(fixtureVault);
    store = new PostgresStructuredStore(await testDatabase());
  });

  // The first save imports the applications. A later save changes none of them.
  async function fresh() {
    await store.save(index.structured);
  }

  it("takes the status of a new application from the file", async () => {
    await fresh();
    const loaded = await store.load();
    expect(loaded.applications.get("example-co-platform-engineer")?.fields.status).toBe("analyzed");
  });

  it("keeps a status that the app set when the files load again", async () => {
    await fresh();
    expect(await store.setStatus("example-co-platform-engineer", "applied")).toBe(true);
    await store.save(index.structured);

    const loaded = await store.load();
    expect(loaded.applications.get("example-co-platform-engineer")?.fields.status).toBe("applied");
  });

  it("removes the warning of a wrong status in the file when the app sets a status", async () => {
    await fresh();
    const before = (await store.load()).applications.get("birchwood-labs-software-engineer");
    expect(before?.warnings).toContainEqual({ field: "status", problem: "invalid" });

    await store.setStatus("birchwood-labs-software-engineer", "interviewing");
    expect((await store.load()).applications.get("birchwood-labs-software-engineer")?.warnings).not.toContainEqual(
      expect.objectContaining({ field: "status" }),
    );

    await store.save(index.structured);
    const after = (await store.load()).applications.get("birchwood-labs-software-engineer");
    expect(after?.fields.status).toBe("interviewing");
    expect(after?.warnings).not.toContainEqual(expect.objectContaining({ field: "status" }));
  });

  it("does not set a status for a slug that no application has", async () => {
    await fresh();
    expect(await store.setStatus("no-such-application", "applied")).toBe(false);
  });
});

describe("VaultStore with a database", () => {
  it("shows the structured data that the database holds", async () => {
    const db = await testDatabase();
    const vault = new VaultStore(fixtureVault, new PostgresStructuredStore(db));
    const loaded = await vault.load();

    const rows = await db.select().from(applications);
    expect(rows.map((row) => row.slug).sort()).toEqual([...loaded.structured.applications.keys()].sort());
  });
});
