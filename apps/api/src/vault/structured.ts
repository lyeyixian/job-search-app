import type { Gap, Grade, RequirementKind } from "./fit.js";
import type { Note } from "./parser.js";
import type { ApplicationDetailFrontmatter, ApplicationFrontmatter, Status, Warning } from "./schema.js";
import type { CompanyRecord, ListingRecord, MarketWriter, SweepRecord } from "./market.js";
import type { ListingState, Triage } from "./shortlist.js";

/** The checked frontmatter of one application, as the database keeps it. */
export type ApplicationRecord = {
  /** The name of the application's folder. */
  slug: string;
  fields: ApplicationFrontmatter & ApplicationDetailFrontmatter;
  /** The warnings of the keys that each view of the application reads. */
  warnings: Warning[];
  /** The warnings of the keys that only the page of the application reads. */
  detailWarnings: Warning[];
};

/** One row of the requirements table of a fit analysis. */
export type RequirementRecord = {
  /** Markdown. */
  requirement: string;
  kind: RequirementKind | null;
  kindNote: string | null;
  /** Markdown. */
  firmness: string;
  grade: Grade | null;
  /** The evidence cell as the fit analysis writes it, with `<note>#<achievement>` references. */
  evidence: string;
};

/** The tables of one fit analysis. */
export type FitTables = {
  requirements: RequirementRecord[];
  gaps: Gap[];
};

/** One row of a company index, as the database keeps it. */
export type IndexRecord = {
  /** The folder of the company in `search/market/`. */
  company: string;
  /** The name of the company, from the heading of its index. */
  companyName: string;
  /** The file name of the listing record without `.md`. */
  slug: string;
  title: string;
  level: string;
  triage: Triage | null;
  reason: string;
  firstSeen: string | null;
  lastSeen: string | null;
  state: ListingState | null;
  /** The slug in the `Application` column, or null if the cell is empty. */
  application: string | null;
  warnings: Warning[];
};

/**
 * The structured data: the frontmatter of each application, the tables of each fit analysis, and
 * all of the market scan. The prose of the applications and the experience stays in the notes.
 */
export type StructuredData = {
  /** Keyed by the slug of the application. */
  applications: Map<string, ApplicationRecord>;
  /** Keyed by the slug of the application. Only an application with a fit analysis has an entry. */
  fitTables: Map<string, FitTables>;
  /** In the order of the files and of the rows. */
  indexRows: IndexRecord[];
  /** The entries of the sweep log, newest first, keyed by the folder of the company. */
  sweeps: Map<string, SweepRecord[]>;
  /** Each company of the market scan, keyed by its folder. */
  companies: Map<string, CompanyRecord>;
  /** Each listing record, in the order of the companies and the slugs. */
  listings: ListingRecord[];
};

/** Saves and loads the structured data. The API keeps it in Postgres. */
export interface StructuredStore extends MarketWriter {
  /**
   * Replaces the data of the applications in one step. An application that already has a status
   * keeps it (ADR-0027). The market scan is saved only into a database that has none of it yet,
   * as its one import (ADR-0028).
   */
  save(data: StructuredData): Promise<void>;
  load(): Promise<StructuredData>;
  /** Sets the status of one application. False if no application has the slug. */
  setStatus(slug: string, status: Status): Promise<boolean>;
}

export type Notes = Map<string, Note>;
