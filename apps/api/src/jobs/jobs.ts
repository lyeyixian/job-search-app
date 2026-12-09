// The jobs that the worker runs, and their steps. See ADR-0029. Postgres keeps them; this file has
// the types and the interface that the rest of the API and the worker use.

export const JOB_STATES = ["waiting", "running", "done", "stopped", "failed"] as const;
export type JobState = (typeof JOB_STATES)[number];

/** The limit that stopped a step. See ADR-0031. */
export const LIMITS = ["turns", "cost", "job-cost"] as const;
export type Limit = (typeof LIMITS)[number];

/** The limits of a scan. See ADR-0031. */
export const SCAN_LIMITS = { maxTurns: 60, maxStepUsd: 3, maxJobUsd: 10 } as const;

/** The limits of a fit analysis of one listing. The owner agreed to them on 2026-12-09. */
export const FIT_LIMITS = { maxTurns: 100, maxUsd: 3 } as const;

export const JOB_KINDS = ["scan", "fit"] as const;
export type JobKind = (typeof JOB_KINDS)[number];

/** A worker that does not renew its lease for this long has stopped. A different worker takes the job. */
export const LEASE_SECONDS = 120;
/** A job that failed to finish this many times is `failed`. */
export const MAX_ATTEMPTS = 3;

export type Step = {
  position: number;
  company: string;
  /** The slug of the listing that a fit analysis promotes. Null for a scan. */
  listing: string | null;
  /** The slug of the application that a fit analysis made. */
  application: string | null;
  state: JobState;
  startedAt: string | null;
  finishedAt: string | null;
  turns: number | null;
  costUsd: number | null;
  inScope: number | null;
  added: number | null;
  closed: number | null;
  limit: Limit | null;
  error: string | null;
};

export type Job = {
  id: string;
  kind: JobKind;
  state: JobState;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  attempts: number;
  steps: Step[];
};

/** What the worker saves when a step ends. */
export type StepResult = Pick<
  Step,
  "turns" | "costUsd" | "inScope" | "added" | "closed" | "limit" | "error" | "application"
> & {
  state: "done" | "stopped" | "failed";
};

/** One listing of a company, as the worker counts the result of a sweep. */
export type ListingMark = { slug: string; state: string | null; lastSeen: string | null };

export interface JobQueue {
  /** Adds a scan of the companies. Null if a scan of one of them is waiting or running. */
  addScan(companies: string[]): Promise<Job | null>;
  get(id: string): Promise<Job | null>;
  /** The newest scan of a company. */
  latestScan(company: string): Promise<Job | null>;
  /** Adds a fit analysis of one listing. Null if one of the same listing is waiting or running. */
  addFit(company: string, listing: string): Promise<Job | null>;
  /** The newest fit analysis of one listing. */
  latestFit(company: string, listing: string): Promise<Job | null>;
  /** The slug of the application that a listing links to, or null. */
  listingApplication(company: string, listing: string): Promise<string | null>;
  /** Takes the oldest waiting job, or a running job whose worker stopped. Null if there is none. */
  claim(): Promise<Job | null>;
  /** Moves the lease of a running job forward. */
  renew(id: string): Promise<void>;
  startStep(id: string, position: number): Promise<void>;
  /** Saves the end of a step. A second save of the same step changes nothing. */
  finishStep(id: string, position: number, result: StepResult): Promise<void>;
  /** Ends the job with the state of its steps. */
  finish(id: string): Promise<Job>;
  /** The listings of a company, to count what a sweep changed. */
  listingMarks(company: string): Promise<ListingMark[]>;
}
