import type { Job, JobQueue } from "../jobs/jobs.js";
import { getListing } from "../vault/companies.js";
import type { VaultStore } from "../vault/store.js";
import type { Result } from "./applications.js";

export type FitCode = "index_not_ready" | "note_not_found" | "listing_closed" | "already_promoted" | "fit_running";

/**
 * Adds a fit analysis of one listing for the worker. A listing with any triage can be promoted.
 * A closed listing and a listing that has an application cannot. See docs/features/promote-a-listing.md.
 */
export async function startFit(
  store: VaultStore,
  queue: JobQueue,
  company: string,
  slug: string,
): Promise<Result<Job, FitCode>> {
  const index = store.index;
  if (!index) return { ok: false, code: "index_not_ready", detail: "The API has no vault index yet." };
  const listing = getListing(index, company, slug);
  if (!listing) return { ok: false, code: "note_not_found", detail: `The company ${company} has no listing ${slug}.` };
  if (listing.state === "closed") {
    return { ok: false, code: "listing_closed", detail: `The listing ${slug} is closed on the job board.` };
  }
  if (listing.application) {
    return {
      ok: false,
      code: "already_promoted",
      detail: `The listing ${slug} is promoted to the application ${listing.application}.`,
    };
  }
  const job = await queue.addFit(company, slug);
  if (!job) return { ok: false, code: "fit_running", detail: `A fit analysis of ${slug} is waiting or running.` };
  return { ok: true, value: job };
}
