import { type ApplicationSummary, listApplications } from "../vault/applications.js";
import type { Status } from "../vault/schema.js";
import type { VaultStore } from "../vault/store.js";

/**
 * The changes and queries that both the REST routes and the MCP server run. See ADR-0026.
 * Each function returns a result with a problem code, so each caller maps it to its own errors.
 */
export type Result<T, C extends string = "index_not_ready" | "note_not_found"> =
  | { ok: true; value: T }
  | { ok: false; code: C; detail: string };

const notReady = { ok: false, code: "index_not_ready", detail: "The API has no vault index yet." } as const;

export type FindQuery = {
  /** Words that the company or the title must contain, with any case. */
  text?: string | undefined;
  status?: Status | undefined;
};

/** The applications that match each part of the query, best fit first. */
export function findApplications(store: VaultStore, query: FindQuery): Result<ApplicationSummary[]> {
  const index = store.index;
  if (!index) return notReady;
  const words = (query.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const applications = listApplications(index).applications.filter((application) => {
    const name = `${application.company ?? ""} ${application.title ?? ""}`.toLowerCase();
    return (!query.status || application.status === query.status) && words.every((word) => name.includes(word));
  });
  return { ok: true, value: applications };
}

/** Sets the status of one application and returns the application with the new status. */
export async function setApplicationStatus(
  store: VaultStore,
  slug: string,
  status: Status,
): Promise<Result<ApplicationSummary>> {
  const outcome = await store.setStatus(slug, status);
  if (outcome === "not-ready") return notReady;
  const application = store.index && listApplications(store.index).applications.find((a) => a.slug === slug);
  if (outcome === "not-found" || !application) {
    return { ok: false, code: "note_not_found", detail: `No application has the slug ${slug}.` };
  }
  return { ok: true, value: application };
}
