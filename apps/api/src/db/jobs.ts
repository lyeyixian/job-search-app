import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import {
  type Job,
  type JobQueue,
  type JobState,
  LEASE_SECONDS,
  type ListingMark,
  MAX_ATTEMPTS,
  type Step,
  type StepResult,
} from "../jobs/jobs.js";
import type { Database, Transaction } from "./client.js";
import { jobSteps, jobs, listingIndexRows } from "./schema.js";

/** The Postgres channel that a change of a job goes to. The payload is the id of the job. See ADR-0030. */
export const JOB_CHANNEL = "jobs";

const ACTIVE: JobState[] = ["waiting", "running"];

/** Postgres gives a time as `2026-12-08 12:00:00.1+00`. The API gives it as ISO 8601. */
const iso = (time: string) => new Date(time).toISOString();
const isoOrNull = (time: string | null) => (time === null ? null : iso(time));

async function notify(tx: Database | Transaction, id: string): Promise<void> {
  await tx.execute(sql`select pg_notify(${JOB_CHANNEL}, ${id})`);
}

/** The jobs table with durable steps. See ADR-0029. */
export class PostgresJobQueue implements JobQueue {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  async #read(tx: Database | Transaction, id: string): Promise<Job | null> {
    const [job] = await tx.select().from(jobs).where(eq(jobs.id, id));
    if (!job) return null;
    const steps = await tx.select().from(jobSteps).where(eq(jobSteps.jobId, id)).orderBy(asc(jobSteps.position));
    return {
      id: job.id,
      kind: job.kind === "fit" ? "fit" : "scan",
      state: job.state,
      createdAt: iso(job.createdAt),
      startedAt: isoOrNull(job.startedAt),
      finishedAt: isoOrNull(job.finishedAt),
      attempts: job.attempts,
      steps: steps.map(
        ({ jobId: _jobId, startedAt, finishedAt, ...step }): Step => ({
          ...step,
          startedAt: isoOrNull(startedAt),
          finishedAt: isoOrNull(finishedAt),
        }),
      ),
    };
  }

  get(id: string): Promise<Job | null> {
    return this.#read(this.#db, id);
  }

  async addScan(companies: string[]): Promise<Job | null> {
    const id = await this.#db.transaction(async (tx) => {
      // One scan of a company at a time. The lock makes two clicks at the same time see each other.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('scan'))`);
      const [busy] = await tx
        .select({ id: jobSteps.jobId })
        .from(jobSteps)
        .innerJoin(jobs, eq(jobs.id, jobSteps.jobId))
        .where(and(eq(jobs.kind, "scan"), inArray(jobSteps.company, companies), inArray(jobs.state, ACTIVE)))
        .limit(1);
      if (busy) return null;
      const [job] = await tx.insert(jobs).values({ kind: "scan" }).returning({ id: jobs.id });
      if (!job) throw new Error("The insert of a job returned no row.");
      await tx.insert(jobSteps).values(companies.map((company, position) => ({ jobId: job.id, position, company })));
      await notify(tx, job.id);
      return job.id;
    });
    return id ? this.get(id) : null;
  }

  async latestScan(company: string): Promise<Job | null> {
    const [found] = await this.#db
      .select({ id: jobs.id })
      .from(jobs)
      .innerJoin(jobSteps, eq(jobs.id, jobSteps.jobId))
      .where(and(eq(jobs.kind, "scan"), eq(jobSteps.company, company)))
      .orderBy(desc(jobs.createdAt))
      .limit(1);
    return found ? this.get(found.id) : null;
  }

  async addFit(company: string, listing: string): Promise<Job | null> {
    const id = await this.#db.transaction(async (tx) => {
      // One fit analysis of a listing at a time, as for a scan.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('fit'))`);
      const [busy] = await tx
        .select({ id: jobSteps.jobId })
        .from(jobSteps)
        .innerJoin(jobs, eq(jobs.id, jobSteps.jobId))
        .where(
          and(
            eq(jobs.kind, "fit"),
            eq(jobSteps.company, company),
            eq(jobSteps.listing, listing),
            inArray(jobs.state, ACTIVE),
          ),
        )
        .limit(1);
      if (busy) return null;
      const [job] = await tx.insert(jobs).values({ kind: "fit" }).returning({ id: jobs.id });
      if (!job) throw new Error("The insert of a job returned no row.");
      await tx.insert(jobSteps).values({ jobId: job.id, position: 0, company, listing });
      await notify(tx, job.id);
      return job.id;
    });
    return id ? this.get(id) : null;
  }

  async latestFit(company: string, listing: string): Promise<Job | null> {
    const [found] = await this.#db
      .select({ id: jobs.id })
      .from(jobs)
      .innerJoin(jobSteps, eq(jobs.id, jobSteps.jobId))
      .where(and(eq(jobs.kind, "fit"), eq(jobSteps.company, company), eq(jobSteps.listing, listing)))
      .orderBy(desc(jobs.createdAt))
      .limit(1);
    return found ? this.get(found.id) : null;
  }

  async listingApplication(company: string, listing: string): Promise<string | null> {
    const [row] = await this.#db
      .select({ application: listingIndexRows.application })
      .from(listingIndexRows)
      .where(and(eq(listingIndexRows.company, company), eq(listingIndexRows.slug, listing)));
    return row?.application ?? null;
  }

  async claim(): Promise<Job | null> {
    const id = await this.#db.transaction(async (tx) => {
      const [candidate] = await tx
        .select({ id: jobs.id, attempts: jobs.attempts })
        .from(jobs)
        .where(or(eq(jobs.state, "waiting"), and(eq(jobs.state, "running"), lt(jobs.leaseUntil, sql`now()`))))
        .orderBy(asc(jobs.createdAt))
        .limit(1)
        .for("update", { skipLocked: true });
      if (!candidate) return null;
      if (candidate.attempts >= MAX_ATTEMPTS) {
        // The job stopped in the middle too many times. The steps that are not done fail.
        await tx
          .update(jobSteps)
          .set({
            state: "failed",
            finishedAt: sql`now()`,
            error: "The worker stopped during this job too many times.",
          })
          .where(and(eq(jobSteps.jobId, candidate.id), inArray(jobSteps.state, ACTIVE)));
        await tx.update(jobs).set({ state: "failed", finishedAt: sql`now()` }).where(eq(jobs.id, candidate.id));
        await notify(tx, candidate.id);
        return "skip";
      }
      await tx
        .update(jobs)
        .set({
          state: "running",
          startedAt: sql`coalesce(${jobs.startedAt}, now())`,
          leaseUntil: sql`now() + make_interval(secs => ${LEASE_SECONDS})`,
          attempts: sql`${jobs.attempts} + 1`,
        })
        .where(eq(jobs.id, candidate.id));
      // A step that was running when the last worker stopped runs again. Its writes are idempotent.
      await tx
        .update(jobSteps)
        .set({ state: "waiting" })
        .where(and(eq(jobSteps.jobId, candidate.id), eq(jobSteps.state, "running")));
      await notify(tx, candidate.id);
      return candidate.id;
    });
    if (id === "skip") return this.claim();
    return id ? this.get(id) : null;
  }

  async renew(id: string): Promise<void> {
    await this.#db
      .update(jobs)
      .set({ leaseUntil: sql`now() + make_interval(secs => ${LEASE_SECONDS})` })
      .where(and(eq(jobs.id, id), eq(jobs.state, "running")));
  }

  async startStep(id: string, position: number): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await tx
        .update(jobSteps)
        .set({ state: "running", startedAt: sql`now()` })
        .where(and(eq(jobSteps.jobId, id), eq(jobSteps.position, position), eq(jobSteps.state, "waiting")));
      await notify(tx, id);
    });
  }

  async finishStep(id: string, position: number, result: StepResult): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await tx
        .update(jobSteps)
        .set({ ...result, finishedAt: sql`now()` })
        .where(and(eq(jobSteps.jobId, id), eq(jobSteps.position, position), inArray(jobSteps.state, ACTIVE)));
      await notify(tx, id);
    });
  }

  async finish(id: string): Promise<Job> {
    await this.#db.transaction(async (tx) => {
      const steps = await tx.select({ state: jobSteps.state }).from(jobSteps).where(eq(jobSteps.jobId, id));
      const states = new Set(steps.map(({ state }) => state));
      const state: JobState = states.has("failed") ? "failed" : states.has("stopped") ? "stopped" : "done";
      await tx.update(jobs).set({ state, finishedAt: sql`now()`, leaseUntil: null }).where(eq(jobs.id, id));
      await notify(tx, id);
    });
    const job = await this.get(id);
    if (!job) throw new Error(`The job ${id} is gone.`);
    return job;
  }

  async listingMarks(company: string): Promise<ListingMark[]> {
    return this.#db
      .select({ slug: listingIndexRows.slug, state: listingIndexRows.state, lastSeen: listingIndexRows.lastSeen })
      .from(listingIndexRows)
      .where(eq(listingIndexRows.company, company));
  }
}
