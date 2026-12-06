import { date, integer, jsonb, pgEnum, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { BRIDGING_ACTIONS, GRADES, REQUIREMENT_KINDS } from "../vault/fit.js";
import { DIRECTIONS, REGIONS, STATUSES, VERDICTS, type Warning } from "../vault/schema.js";
import { LISTING_STATES, TRIAGES } from "../vault/shortlist.js";

// The structured data of the vault. The prose stays in the notes. See ADR-0017.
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

/** The frontmatter of each `applications/<slug>/posting.md`. */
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
  /** The warnings of the keys that each view of the application reads. */
  warnings: jsonb().$type<Warning[]>().notNull().default([]),
  /** The warnings of the keys that only the page of the application reads. */
  detailWarnings: jsonb().$type<Warning[]>().notNull().default([]),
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

/** Each row of each `search/market/<company>/index.md`. */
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
  (table) => [primaryKey({ columns: [table.company, table.position] })],
);

/** The day of each sweep in the sweep log of each company index. */
export const sweeps = pgTable(
  "sweeps",
  {
    company: text().notNull(),
    day: date({ mode: "string" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.company, table.day] })],
);
