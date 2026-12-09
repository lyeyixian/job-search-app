import type { Gap, Grade, RequirementKind } from "./fit.js";
import type { CompanyRecord, ListingRecord, MarketWriter, SweepRecord } from "./market.js";
import type { Note } from "./parser.js";
import type { ApplicationDetailFrontmatter, ApplicationFrontmatter, Status, Warning } from "./schema.js";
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
  /**
   * The note below the frontmatter: the posting text and the `## Fit analysis` section. Null
   * only for a database from before the one import of the applications. See ADR-0034.
   */
  body: string | null;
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
 * The data that the database owns: each application with its fit analysis, and all of the market
 * scan. The prose of the experience stays in the notes. See ADR-0034.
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
  /** The slugs of the applications that have a tailored resume. See ADR-0036. */
  resumes: Set<string>;
};

/** The tailored resume of one application: its `resume.yaml` and the PDF made from it. */
export type ResumeFiles = {
  slug: string;
  yaml: string;
  pdf: Uint8Array;
};

/** Saves and loads the structured data. The API keeps it in Postgres. */
export interface StructuredStore extends MarketWriter {
  /**
   * The one import of the vault. The applications are saved only into a database that owns none
   * of them yet (ADR-0034). An application that already has a status keeps it (ADR-0027). The
   * market scan is saved only into a database that has none of it yet (ADR-0028).
   */
  save(data: StructuredData): Promise<void>;
  /**
   * Adds an application, or replaces all of the application with the same slug, with its fit
   * tables. An application that exists keeps its status. With a source listing, the listing links
   * to the application in the same step. False if the source listing does not exist.
   */
  saveApplication(record: ApplicationRecord, tables: FitTables | null): Promise<boolean>;
  load(): Promise<StructuredData>;
  /** Sets the status of one application. False if no application has the slug. */
  setStatus(slug: string, status: Status): Promise<boolean>;
  /**
   * The one import of the tailored resumes of the vault. It calls `read` and saves the resumes
   * only into a database that has no resume yet. See ADR-0036.
   */
  importResumes(read: () => Promise<ResumeFiles[]>): Promise<void>;
  /** Adds or replaces the resume of one application. */
  saveResume(resume: ResumeFiles): Promise<void>;
  /** The resume of one application, or null if it has none. */
  getResume(slug: string): Promise<ResumeFiles | null>;
}

export type Notes = Map<string, Note>;
