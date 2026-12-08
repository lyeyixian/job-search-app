import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { getCompany, getListing } from "../vault/companies.js";
import { loadVault, type VaultIndex } from "../vault/load.js";
import type { WatchlistRecord } from "../vault/market.js";
import { VaultStore } from "../vault/store.js";
import { PostgresStructuredStore } from "./structured.js";
import { testDatabase, testStructuredStore } from "./test-database.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

const WATCHLIST: WatchlistRecord = {
  board: "https://example.com/acme/jobs",
  recipe: "",
  rendering: "",
  needsBrowser: false,
  notes: "",
  pay: "",
  remote: "",
  mode: "active",
};

describe("the import of the market scan", () => {
  let index: VaultIndex;
  let store: PostgresStructuredStore;
  beforeAll(async () => {
    index = await loadVault(fixtureVault);
    store = new PostgresStructuredStore(await testDatabase());
    await store.save(index.structured);
  });

  it("imports the companies, the listing records, the rows and the sweep log of the vault", async () => {
    const loaded = await store.load();

    expect(loaded.companies).toEqual(index.structured.companies);
    expect(loaded.listings).toEqual(index.structured.listings);
    expect(loaded.indexRows).toEqual(index.structured.indexRows);
    expect(loaded.sweeps).toEqual(index.structured.sweeps);
    expect(loaded.sweeps.get("example-co")?.[2]).toEqual({
      day: "2026-10-01",
      log: "recipe: `location=Singapore` (made-up recipe). First sweep, 4 listings.",
    });
  });

  it("does not import the market scan again", async () => {
    await store.save({ ...index.structured, indexRows: [], sweeps: new Map(), companies: new Map(), listings: [] });
    const loaded = await store.load();

    expect(loaded.indexRows).toEqual(index.structured.indexRows);
    expect(loaded.companies.size).toBe(index.structured.companies.size);
  });
});

describe("the writes of a scan", () => {
  let store: PostgresStructuredStore;
  beforeAll(async () => {
    store = new PostgresStructuredStore(await testDatabase());
    const index = await loadVault(fixtureVault);
    // The import happens in the file's first describe, or here if this one runs alone.
    await store.save(index.structured);
  });

  it("adds a new listing with its record and its row, and updates a listing that is there", async () => {
    const result = await store.saveListings("example-co", "2026-11-02", [
      {
        slug: "ml-engineer-1005",
        title: "ML Engineer",
        level: "Mid",
        triage: "maybe",
        reason: "Agentic body, unclear scope",
        boardId: "1005",
        url: "https://example.com/careers/1005",
        region: "sg",
        body: "Build the agents.",
      },
      {
        slug: "platform-engineer-1002",
        title: "Platform Engineer",
        level: "Mid",
        triage: "reject",
        reason: "Now an on-call role",
      },
      { slug: "no-body-1006", title: "No Body", level: "Mid", triage: "reject", reason: "None" },
    ]);

    expect(result).toEqual({
      added: ["ml-engineer-1005"],
      updated: ["platform-engineer-1002"],
      skipped: ["no-body-1006"],
    });
    const loaded = await store.load();
    const rows = loaded.indexRows.filter((row) => row.company === "example-co");
    expect(rows.find((row) => row.slug === "ml-engineer-1005")).toMatchObject({
      companyName: "Example Co",
      triage: "maybe",
      firstSeen: "2026-11-02",
      lastSeen: "2026-11-02",
      state: "open",
      application: null,
    });
    expect(rows.find((row) => row.slug === "platform-engineer-1002")).toMatchObject({
      triage: "reject",
      reason: "Now an on-call role",
      firstSeen: "2026-10-01",
      lastSeen: "2026-11-02",
    });
    expect(loaded.listings.find((listing) => listing.slug === "ml-engineer-1005")).toEqual({
      company: "example-co",
      slug: "ml-engineer-1005",
      frontmatter: {
        type: "listing",
        company: "example-co",
        "board-id": "1005",
        title: "ML Engineer",
        url: "https://example.com/careers/1005",
        region: "sg",
        "level-hint": "Mid",
        "first-seen": "2026-11-02",
      },
      body: "# ML Engineer\n\nBuild the agents.",
    });
  });

  it("gives the same rows when the same save runs again, and never changes a listing record", async () => {
    const save = () =>
      store.saveListings("example-co", "2026-11-02", [
        {
          slug: "ml-engineer-1005",
          title: "ML Engineer",
          level: "Mid",
          triage: "maybe",
          reason: "Agentic body, unclear scope",
          body: "A different body.",
        },
      ]);
    await save();
    const before = await store.load();
    await save();
    const after = await store.load();

    expect(after.indexRows).toEqual(before.indexRows);
    expect(after.listings.find((listing) => listing.slug === "ml-engineer-1005")?.body).toBe(
      "# ML Engineer\n\nBuild the agents.",
    );
  });

  it("records a sweep and closes each open listing that the sweep did not find", async () => {
    const changed = await store.recordSweep("example-co", "2026-11-02", "recipe: unchanged. 2 listings.", "closed");
    const loaded = await store.load();
    const states = Object.fromEntries(
      loaded.indexRows.filter((row) => row.company === "example-co").map((row) => [row.slug, row.state]),
    );

    expect(changed).toBe(2);
    expect(states).toEqual({
      "backend-engineer-1001": "closed",
      "platform-engineer-1002": "open",
      "support-engineer-1003": "closed",
      "data-engineer-1004": "closed",
      "ml-engineer-1005": "open",
    });
    expect(loaded.sweeps.get("example-co")?.[0]).toEqual({ day: "2026-11-02", log: "recipe: unchanged. 2 listings." });
    expect(await store.recordSweep("example-co", "2026-11-02", "recipe: unchanged. 2 listings.", "closed")).toBe(0);
  });

  it("sets a missing listing to unknown when the recipe changed", async () => {
    await store.saveListings("kestrel-pay", "2026-11-03", []);
    await store.recordSweep("kestrel-pay", "2026-11-03", "recipe: changed.", "unknown");
    const loaded = await store.load();

    expect(
      loaded.indexRows.filter((row) => row.company === "kestrel-pay" && row.state === "open").map((row) => row.slug),
    ).toEqual([]);
    expect(loaded.indexRows.filter((row) => row.company === "kestrel-pay").map((row) => row.state)).toContain(
      "unknown",
    );
  });

  it("returns null for a company that does not exist", async () => {
    expect(await store.saveListings("no-such-company", "2026-11-02", [])).toBeNull();
    expect(await store.recordSweep("no-such-company", "2026-11-02", "", "closed")).toBeNull();
  });

  it("links a listing to its application", async () => {
    expect(await store.linkApplication("orchard-robotics", "software-engineer-3001", "orchard-swe")).toBe(true);
    expect(await store.linkApplication("orchard-robotics", "no-such-listing", "orchard-swe")).toBe(false);
    const row = (await store.load()).indexRows.find((candidate) => candidate.slug === "software-engineer-3001");

    expect(row?.application).toBe("orchard-swe");
  });
});

describe("the watchlist", () => {
  let store: PostgresStructuredStore;
  beforeAll(async () => {
    store = new PostgresStructuredStore(await testDatabase());
    await store.save((await loadVault(fixtureVault)).structured);
  });

  it("changes the fields that the change names and keeps the others", async () => {
    expect(await store.saveWatchlist("marlow-freight", { mode: "active", needsBrowser: true })).toBe(true);
    const company = (await store.load()).companies.get("marlow-freight");

    expect(company?.watchlist).toMatchObject({
      mode: "active",
      needsBrowser: true,
      board: "https://example.com/marlow-freight/jobs",
    });
    expect(await store.saveWatchlist("no-such-company", { mode: "watch" })).toBe(false);
  });

  it("adds a company, and refuses a second company with the same name", async () => {
    expect(await store.addCompany("Acme Labs", WATCHLIST)).toBe("acme-labs");
    expect(await store.addCompany("acme labs", WATCHLIST)).toBeNull();
    expect(await store.addCompany("Example Co", WATCHLIST)).toBeNull();
    const company = (await store.load()).companies.get("acme-labs");

    expect(company).toEqual({ slug: "acme-labs", name: "Acme Labs", lastSwept: null, watchlist: WATCHLIST });
  });
});

describe("VaultStore.write", () => {
  it("shows the change in the index at once, and a load of the vault does not undo it", async () => {
    const store = new VaultStore(fixtureVault, testStructuredStore());
    await store.load();
    await store.write("db.save_listings", (structured) =>
      structured.saveListings("orchard-robotics", "2026-11-04", [
        {
          slug: "agent-engineer-3004",
          title: "Agent Engineer",
          level: "Mid",
          triage: "shortlist",
          reason: "Agents",
          body: "Text.",
        },
      ]),
    );
    const index = store.index;
    if (!index) throw new Error("no index");

    expect(getListing(index, "orchard-robotics", "agent-engineer-3004")).toMatchObject({
      title: "Agent Engineer",
      triage: "shortlist",
      body: "Text.",
    });
    const reloaded = await store.load();
    expect(getCompany(reloaded, "orchard-robotics")?.listings.map((row) => row.slug)).toContain("agent-engineer-3004");
  });
});
