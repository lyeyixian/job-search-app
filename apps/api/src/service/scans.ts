import type { Job, JobQueue } from "../jobs/jobs.js";
import type { ScanAll, ScanAllRuns } from "../jobs/scan-all.js";
import { getCompany } from "../vault/companies.js";
import type { VaultStore } from "../vault/store.js";
import type { Result } from "./applications.js";
import { getWatchlist } from "./market.js";

export type ScanCode = "index_not_ready" | "note_not_found" | "needs_browser" | "scan_running";

/** Adds a scan of one company for the worker. See ADR-0029. */
export async function startScan(store: VaultStore, queue: JobQueue, company: string): Promise<Result<Job, ScanCode>> {
  const index = store.index;
  if (!index) return { ok: false, code: "index_not_ready", detail: "The API has no vault index yet." };
  const watchlist = getCompany(index, company)?.watchlist;
  if (!watchlist) return { ok: false, code: "note_not_found", detail: `The watchlist has no company ${company}.` };
  if (watchlist.needsBrowser) {
    return { ok: false, code: "needs_browser", detail: `The job board of ${company} needs a browser.` };
  }
  const job = await queue.addScan([company]);
  if (!job) return { ok: false, code: "scan_running", detail: `A scan of ${company} is waiting or running.` };
  return { ok: true, value: job };
}

export type ScanAllCode = "index_not_ready" | "scan_running" | "nothing_to_scan";

/**
 * Adds one scan job for each company with the mode `active` whose job board needs no browser and
 * that no sweep found today. See ADR-0035.
 */
export async function startScanAll(
  store: VaultStore,
  runs: ScanAllRuns,
  today: string,
): Promise<Result<ScanAll, ScanAllCode>> {
  const watchlist = getWatchlist(store);
  if (!watchlist.ok) return { ok: false, code: "index_not_ready", detail: "The API has no vault index yet." };
  const companies = watchlist.value
    .filter((entry) => entry.mode === "active" && !entry.needsBrowser && entry.lastSwept !== today)
    .map((entry) => entry.slug);
  const run = await runs.add(companies);
  if (run === "running") {
    return { ok: false, code: "scan_running", detail: "A scan of all companies is waiting or running." };
  }
  if (run === "empty") return { ok: false, code: "nothing_to_scan", detail: "No company needs a scan today." };
  return { ok: true, value: run };
}
