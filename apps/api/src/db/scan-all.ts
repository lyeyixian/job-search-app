import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { JobState } from "../jobs/jobs.js";
import type { ScanAll, ScanAllRuns } from "../jobs/scan-all.js";
import type { Database, Transaction } from "./client.js";
import { JOB_CHANNEL } from "./jobs.js";
import { jobSteps, jobs, scanAllJobs } from "./schema.js";

const ACTIVE: JobState[] = ["waiting", "running"];
const ENDED = new Set<JobState>(["done", "stopped", "failed"]);

const iso = (time: string) => new Date(time).toISOString();

/** The scans of all companies, as rows that group scan jobs. See ADR-0035. */
export class PostgresScanAllRuns implements ScanAllRuns {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  async #read(tx: Database | Transaction, runId: string): Promise<ScanAll | null> {
    // A scan job of a scan of all companies has one step: its company.
    const rows = await tx
      .select({
        id: jobs.id,
        state: jobs.state,
        createdAt: jobs.createdAt,
        startedAt: jobs.startedAt,
        finishedAt: jobs.finishedAt,
        company: jobSteps.company,
        costUsd: jobSteps.costUsd,
        added: jobSteps.added,
        closed: jobSteps.closed,
      })
      .from(scanAllJobs)
      .innerJoin(jobs, eq(jobs.id, scanAllJobs.jobId))
      .innerJoin(jobSteps, and(eq(jobSteps.jobId, jobs.id), eq(jobSteps.position, 0)))
      .where(eq(scanAllJobs.runId, runId))
      .orderBy(asc(scanAllJobs.position));
    const first = rows[0];
    if (!first) return null;
    const ended = rows.filter((row) => ENDED.has(row.state));
    const done = ended.length === rows.length;
    const starts = rows.flatMap((row) => (row.startedAt ? [iso(row.startedAt)] : [])).sort();
    const ends = rows.flatMap((row) => (row.finishedAt ? [iso(row.finishedAt)] : [])).sort();
    const sum = (pick: (row: (typeof rows)[number]) => number | null) =>
      rows.reduce((total, row) => total + (pick(row) ?? 0), 0);
    return {
      id: runId,
      createdAt: iso(first.createdAt),
      state: done ? "done" : "running",
      startedAt: starts[0] ?? null,
      finishedAt: done ? (ends.at(-1) ?? null) : null,
      ended: ended.length,
      swept: ended.filter((row) => row.state === "done").length,
      costUsd: sum((row) => row.costUsd),
      added: sum((row) => row.added),
      closed: sum((row) => row.closed),
      companies: rows.map(({ id, company, state, costUsd, added, closed }) => ({
        id,
        company,
        state,
        costUsd,
        added,
        closed,
      })),
    };
  }

  get(id: string): Promise<ScanAll | null> {
    return this.#read(this.#db, id);
  }

  async latest(): Promise<ScanAll | null> {
    const [found] = await this.#db
      .select({ runId: scanAllJobs.runId })
      .from(scanAllJobs)
      .innerJoin(jobs, eq(jobs.id, scanAllJobs.jobId))
      .orderBy(desc(jobs.createdAt))
      .limit(1);
    return found ? this.get(found.runId) : null;
  }

  async add(companies: string[]): Promise<ScanAll | "running" | "empty"> {
    const result = await this.#db.transaction(async (tx) => {
      // The same lock as a scan of one company, so that the two never add a scan of the same company.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('scan'))`);
      const [running] = await tx
        .select({ id: jobs.id })
        .from(scanAllJobs)
        .innerJoin(jobs, eq(jobs.id, scanAllJobs.jobId))
        .where(inArray(jobs.state, ACTIVE))
        .limit(1);
      if (running) return "running" as const;
      const busy =
        companies.length === 0
          ? []
          : await tx
              .select({ company: jobSteps.company })
              .from(jobSteps)
              .innerJoin(jobs, eq(jobs.id, jobSteps.jobId))
              .where(and(eq(jobs.kind, "scan"), inArray(jobSteps.company, companies), inArray(jobs.state, ACTIVE)));
      const skip = new Set(busy.map(({ company }) => company));
      const free = companies.filter((company) => !skip.has(company));
      if (free.length === 0) return "empty" as const;
      const runId = randomUUID();
      const added = await tx
        .insert(jobs)
        // The worker takes the oldest job first. A clock time for each row keeps the order of the run.
        .values(free.map(() => ({ kind: "scan", createdAt: sql`clock_timestamp()` })))
        .returning({ id: jobs.id });
      if (added.length !== free.length) throw new Error("The insert of the jobs returned the wrong rows.");
      await tx
        .insert(jobSteps)
        .values(added.map(({ id }, index) => ({ jobId: id, position: 0, company: free[index] as string })));
      await tx.insert(scanAllJobs).values(added.map(({ id }, position) => ({ runId, jobId: id, position })));
      for (const { id } of added) await tx.execute(sql`select pg_notify(${JOB_CHANNEL}, ${id})`);
      return runId;
    });
    if (result === "running" || result === "empty") return result;
    const run = await this.get(result);
    if (!run) throw new Error(`The scan of all companies ${result} is gone.`);
    return run;
  }
}
