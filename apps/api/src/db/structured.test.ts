import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { loadVault, type VaultIndex } from "../vault/load.js";
import { VaultStore } from "../vault/store.js";
import { applications } from "./schema.js";
import { PostgresStructuredStore } from "./structured.js";
import { testDatabase } from "./test-database.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

describe("PostgresStructuredStore", () => {
  let index: VaultIndex;
  let store: PostgresStructuredStore;
  beforeAll(async () => {
    index = await loadVault(fixtureVault);
    store = new PostgresStructuredStore(await testDatabase());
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

  it("replaces all the rows on each save", async () => {
    await store.save(index.structured);
    await store.save({ ...index.structured, applications: new Map(), fitTables: new Map() });
    const loaded = await store.load();

    expect(loaded.applications.size).toBe(0);
    expect(loaded.fitTables.size).toBe(0);
    expect(loaded.indexRows).toEqual(index.structured.indexRows);
  });

  it("keeps the old rows if a save fails", async () => {
    await store.save(index.structured);
    const broken = new Map(index.structured.applications);
    const first = [...broken.values()][0];
    if (!first) throw new Error("the fixture vault has no application");
    // A status that the enum does not permit makes the insert fail.
    broken.set("broken", { ...first, slug: "broken", fields: { ...first.fields, status: "lost" as never } });

    await expect(store.save({ ...index.structured, applications: broken })).rejects.toThrow();
    expect((await store.load()).applications).toEqual(index.structured.applications);
  });
});

describe("the status of an application", () => {
  let index: VaultIndex;
  let store: PostgresStructuredStore;
  beforeAll(async () => {
    index = await loadVault(fixtureVault);
    store = new PostgresStructuredStore(await testDatabase());
  });

  // Each test starts with no application in the database, so each file status is new.
  async function fresh() {
    await store.save({ ...index.structured, applications: new Map(), fitTables: new Map() });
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
