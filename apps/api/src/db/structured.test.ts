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

describe("VaultStore with a database", () => {
  it("shows the structured data that the database holds", async () => {
    const db = await testDatabase();
    const vault = new VaultStore(fixtureVault, new PostgresStructuredStore(db));
    const loaded = await vault.load();

    const rows = await db.select().from(applications);
    expect(rows.map((row) => row.slug).sort()).toEqual([...loaded.structured.applications.keys()].sort());
  });
});
