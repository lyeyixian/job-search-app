import { type ApplicationSummary, frontmatterOf, listApplications, postingPath } from "../vault/applications.js";
import { parseFitTables, splitPosting } from "../vault/fit.js";
import {
  checkApplication,
  checkApplicationDetail,
  type Direction,
  type Region,
  type Status,
  type Verdict,
} from "../vault/schema.js";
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

/** An application as `/fit` saves it: the keys of `SCHEMA.md` of the vault, and the note body. */
export type ApplicationInput = {
  /** `<company>-<title>` in kebab-case. */
  slug: string;
  company: string;
  title: string;
  region: Region;
  url: string | null;
  /** `<company>/<listing-slug>` of the listing that the application came from, or null. */
  sourceListing: string | null;
  captured: string;
  verdict: Verdict | null;
  direction: Direction | null;
  analyzed: string | null;
  /** The posting text, verbatim, and the `## Fit analysis` section after it. Markdown. */
  body: string;
};

/** The note of one application, as `/fit` and `/resume` read it. */
export type ApplicationNote = {
  slug: string;
  frontmatter: Record<string, unknown>;
  body: string;
};

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Adds an application, or replaces all of the application with the same slug, and returns it. An
 * application that exists keeps its status. A new one starts as `analyzed`. With a source listing,
 * the listing links to the application. See ADR-0034.
 */
export async function saveApplication(
  store: VaultStore,
  input: ApplicationInput,
): Promise<Result<ApplicationSummary, "index_not_ready" | "note_not_found" | "invalid_request">> {
  if (!SLUG.test(input.slug)) {
    return { ok: false, code: "invalid_request", detail: `The slug ${input.slug} is not kebab-case.` };
  }
  const frontmatter = {
    company: input.company,
    title: input.title,
    region: input.region,
    status: "analyzed",
    captured: input.captured,
    verdict: input.verdict,
    direction: input.direction,
    url: input.url,
    "source-listing": input.sourceListing,
    analyzed: input.analyzed,
  };
  const base = checkApplication(frontmatter);
  const detail = checkApplicationDetail(frontmatter);
  const broken = [...base.warnings, ...detail.warnings];
  if (broken.length > 0) {
    const fields = broken.map(({ field, problem }) => `${field} is ${problem}`).join(", ");
    return { ok: false, code: "invalid_request", detail: `The application breaks the schema: ${fields}.` };
  }
  const fit = splitPosting(input.body).fit;
  const saved = await store.write("db.save_application", (db) =>
    db.saveApplication(
      {
        slug: input.slug,
        fields: { ...base.fields, ...detail.fields },
        warnings: [],
        detailWarnings: [],
        body: input.body,
      },
      fit === null ? null : parseFitTables(fit),
    ),
  );
  if (saved === null) return notReady;
  if (!saved) {
    return { ok: false, code: "note_not_found", detail: `The market scan has no listing ${input.sourceListing}.` };
  }
  const application = store.index && listApplications(store.index).applications.find((a) => a.slug === input.slug);
  if (!application) return { ok: false, code: "note_not_found", detail: `No application has the slug ${input.slug}.` };
  return { ok: true, value: application };
}

/** The frontmatter and the body of one application. */
export function getApplicationNote(store: VaultStore, slug: string): Result<ApplicationNote> {
  const index = store.index;
  if (!index) return notReady;
  const record = index.structured.applications.get(slug);
  const note = index.notes.get(postingPath(slug));
  if (!record || !note) {
    return { ok: false, code: "note_not_found", detail: `No application has the slug ${slug}.` };
  }
  return { ok: true, value: { slug, frontmatter: frontmatterOf(record), body: note.body } };
}
