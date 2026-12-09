import type { Job, JobState } from "./jobs.js";

// A scan of all companies is one scan job for each company, so each company keeps the limits of
// ADR-0031 and the scan of all companies has no limit of its own. See ADR-0035.

/** One company of a scan of all companies, and the state of its scan job. */
export type ScanAllCompany = Pick<Job, "id"> & {
  company: string;
  state: JobState;
  costUsd: number | null;
  added: number | null;
  closed: number | null;
};

/** A scan of all companies, with the totals of its scan jobs. */
export type ScanAll = {
  id: string;
  createdAt: string;
  /** `running` until each scan job ended, then `done`. */
  state: "running" | "done";
  /** The start of the first scan job that started. */
  startedAt: string | null;
  /** The end of the last scan job, after each one ended. */
  finishedAt: string | null;
  /** The scan jobs that ended. */
  ended: number;
  /** The scan jobs that ended with the state `done`. */
  swept: number;
  costUsd: number;
  added: number;
  closed: number;
  /** Each company, in the order of the run. */
  companies: ScanAllCompany[];
};

export interface ScanAllRuns {
  /**
   * Adds one scan job for each company that has no scan job that is waiting or running.
   * `running` if a scan of all companies is waiting or running. `empty` if each company is busy.
   */
  add(companies: string[]): Promise<ScanAll | "running" | "empty">;
  get(id: string): Promise<ScanAll | null>;
  /** The newest scan of all companies. */
  latest(): Promise<ScanAll | null>;
}
