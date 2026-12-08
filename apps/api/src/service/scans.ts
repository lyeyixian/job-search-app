import type { Job, JobQueue } from "../jobs/jobs.js";
import { getCompany } from "../vault/companies.js";
import type { VaultStore } from "../vault/store.js";
import type { Result } from "./applications.js";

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
