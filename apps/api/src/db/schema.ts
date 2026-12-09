import {
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { JOB_STATES, LIMITS } from "../jobs/jobs.js";
import { BRIDGING_ACTIONS, GRADES, REQUIREMENT_KINDS } from "../vault/fit.js";
import { MODES } from "../vault/market.js";
import { DIRECTIONS, REGIONS, STATUSES, VERDICTS, type Warning } from "../vault/schema.js";
import { LISTING_STATES, TRIAGES } from "../vault/shortlist.js";

// The structured data of the vault. The prose of the experience stays in the notes. See ADR-0017.
// The database owns each application, its posting text and its fit analysis included. See ADR-0034.
// A value that breaks the vault's rules is null here, and its warning is in `warnings`.

export const region = pgEnum("region", REGIONS);
export const status = pgEnum("status", STATUSES);
export const verdict = pgEnum("verdict", VERDICTS);
export const direction = pgEnum("direction", DIRECTIONS);
export const requirementKind = pgEnum("requirement_kind", REQUIREMENT_KINDS);
export const grade = pgEnum("grade", GRADES);
export const bridgingAction = pgEnum("bridging_action", BRIDGING_ACTIONS);
export const triage = pgEnum("triage", TRIAGES);
export const listingState = pgEnum("listing_state", LISTING_STATES);
export const mode = pgEnum("mode", MODES);

/** Each application: the frontmatter and the body of its `posting.md`. See ADR-0034. */
export const applications = pgTable("applications", {
  slug: text().primaryKey(),
  company: text(),
  title: text(),
  region: region(),
  status: status(),
  url: text(),
  sourceListing: text(),
  captured: date({ mode: "string" }),
  verdict: verdict(),
  direction: direction(),
  analyzed: date({ mode: "string" }),
  /**
   * The note below the frontmatter: the posting text and the `## Fit analysis` section, as
   * markdown. Null only before the one import of the applications.
   */
  body: text(),
  /** The warnings of the keys that each view of the application reads. */
  warnings: jsonb().$type<Warning[]>().notNull().default([]),
  /** The warnings of the keys that only the page of the application reads. */
  detailWarnings: jsonb().$type<Warning[]>().notNull().default([]),
});

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
});

/**
 * The tailored resume of each application: the `resume.yaml` and the PDF that the render script of
 * the vault made from it. A save writes both, or neither. See ADR-0036.
 *
 * No foreign key: `/fit` replaces the row of an application when it runs again, and a cascade would
 * then delete the resume.
 */
export const resumes = pgTable("resumes", {
  applicationSlug: text().primaryKey(),
  yaml: text().notNull(),
  pdf: bytea().notNull(),
  savedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Each row of the requirements table of each fit analysis. */
export const fitRequirements = pgTable(
  "fit_requirements",
  {
    applicationSlug: text()
      .notNull()
      .references(() => applications.slug, { onDelete: "cascade" }),
    /** The order of the row in the table, from 0. */
    position: integer().notNull(),
    requirement: text().notNull(),
    kind: requirementKind(),
    kindNote: text(),
    firmness: text().notNull(),
    grade: grade(),
    /** The evidence cell as the fit analysis writes it, with `<note>#<achievement>` references. */
    evidence: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.applicationSlug, table.position] })],
);

/** Each gap of each fit analysis, with its bridging action. */
export const fitGaps = pgTable(
  "fit_gaps",
  {
    applicationSlug: text()
      .notNull()
      .references(() => applications.slug, { onDelete: "cascade" }),
    position: integer().notNull(),
    kind: requirementKind(),
    requirement: text(),
    grade: grade(),
    action: bridgingAction(),
    text: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.applicationSlug, table.position] })],
);

/** Each row of each company index: the data of a listing that a sweep changes. */
export const listingIndexRows = pgTable(
  "listing_index_rows",
  {
    /** The folder of the company in `search/market/`. */
    company: text().notNull(),
    /** The order of the row in all the company indexes, from 0. */
    position: integer().notNull(),
    companyName: text().notNull(),
    /** The file name of the listing record without `.md`. */
    slug: text().notNull(),
    title: text().notNull(),
    level: text().notNull(),
    triage: triage(),
    reason: text().notNull(),
    firstSeen: date({ mode: "string" }),
    lastSeen: date({ mode: "string" }),
    state: listingState(),
    /** The slug in the `Application` column. It can name an application that does not exist. */
    application: text(),
    warnings: jsonb().$type<Warning[]>().notNull().default([]),
  },
  (table) => [
    primaryKey({ columns: [table.company, table.position] }),
    uniqueIndex("listing_index_rows_company_slug").on(table.company, table.slug),
  ],
);

/** The entries of the sweep log of each company. */
export const sweeps = pgTable(
  "sweeps",
  {
    company: text().notNull(),
    day: date({ mode: "string" }).notNull(),
    /** The entry as markdown, without the day: the recipe, the counts and what changed. */
    log: text().notNull().default(""),
  },
  (table) => [primaryKey({ columns: [table.company, table.day] })],
);

/** Each company of the market scan, with its watchlist entry. The database owns it. See ADR-0032. */
export const companies = pgTable("companies", {
  /** The folder of the company in `search/market/`. */
  slug: text().primaryKey(),
  name: text().notNull(),
  /** The day of the last sweep that the watchlist recorded before the import. */
  lastSwept: date({ mode: "string" }),
  onWatchlist: boolean().notNull().default(false),
  board: text().notNull().default(""),
  recipe: text().notNull().default(""),
  rendering: text().notNull().default(""),
  needsBrowser: boolean().notNull().default(false),
  notes: text().notNull().default(""),
  pay: text().notNull().default(""),
  remote: text().notNull().default(""),
  mode: mode(),
});

/** Each listing record: the posting as the first sweep that found it fetched it. See ADR-0028. */
export const listings = pgTable(
  "listings",
  {
    company: text().notNull(),
    /** The file name of the listing record without `.md`. */
    slug: text().notNull(),
    frontmatter: jsonb().$type<Record<string, unknown>>().notNull(),
    /** The posting as markdown, with its title line. */
    body: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.company, table.slug] })],
);

export const jobState = pgEnum("job_state", JOB_STATES);
export const limit = pgEnum("limit", LIMITS);

const time = () => timestamp({ withTimezone: true, mode: "string" });

/** Each job that the worker runs. See ADR-0029. */
export const jobs = pgTable(
  "jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** `scan` or `fit`. */
    kind: text().notNull(),
    state: jobState().notNull().default("waiting"),
    createdAt: time().notNull().defaultNow(),
    startedAt: time(),
    finishedAt: time(),
    /** A worker that runs the job renews this time. After it, a different worker can take the job. */
    leaseUntil: time(),
    attempts: integer().notNull().default(0),
  },
  (table) => [index("jobs_state").on(table.state, table.createdAt)],
);

/** Each step of a job, such as one company of a scan. The worker saves a step when it ends. */
export const jobSteps = pgTable(
  "job_steps",
  {
    jobId: uuid()
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    /** The folder of the company that the step scans, or of the listing that it analyzes. */
    company: text().notNull(),
    /** The slug of the listing that a fit analysis promotes. Null for a scan. */
    listing: text(),
    /** The slug of the application that a fit analysis made. */
    application: text(),
    state: jobState().notNull().default("waiting"),
    startedAt: time(),
    finishedAt: time(),
    turns: integer(),
    costUsd: doublePrecision(),
    /** The listings that the sweep found. */
    inScope: integer(),
    added: integer(),
    closed: integer(),
    /** The limit that stopped the step. */
    limit: limit(),
    /** One sentence for the page. */
    error: text(),
  },
  (table) => [primaryKey({ columns: [table.jobId, table.position] }), index("job_steps_company").on(table.company)],
);
