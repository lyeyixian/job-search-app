import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { testStructuredStore } from "../db/test-database.js";
import type { ScanAll, ScanAllRuns } from "../jobs/scan-all.js";
import { VaultStore } from "../vault/store.js";
import { startScanAll } from "./scans.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

/** Runs that keep the companies of each add, and add each one. */
function recordingRuns(): ScanAllRuns & { asked: string[][] } {
  const asked: string[][] = [];
  return {
    asked,
    add: async (companies) => {
      asked.push(companies);
      return { id: "run", companies: [] } as unknown as ScanAll;
    },
    get: async () => null,
    latest: async () => null,
  };
}

describe("startScanAll", () => {
  const store = new VaultStore(fixtureVault, testStructuredStore());
  beforeAll(async () => {
    await store.load();
  });

  it("leaves out a company that a sweep found today", async () => {
    const runs = recordingRuns();
    // The fixture vault last swept Example Co on 2026-10-20.
    const result = await startScanAll(store, runs, "2026-10-20");

    expect(result.ok).toBe(true);
    expect(runs.asked).toEqual([["kestrel-pay", "orchard-robotics"]]);
  });

  it("returns nothing_to_scan when each company is busy", async () => {
    const runs: ScanAllRuns = { ...recordingRuns(), add: async () => "empty" };
    expect(await startScanAll(store, runs, "2026-12-09")).toMatchObject({ ok: false, code: "nothing_to_scan" });
  });

  it("returns index_not_ready before the first load", async () => {
    const empty = new VaultStore(fixtureVault, testStructuredStore());
    expect(await startScanAll(empty, recordingRuns(), "2026-12-09")).toMatchObject({
      ok: false,
      code: "index_not_ready",
    });
  });
});
