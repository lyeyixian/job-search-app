import { FIT_LIMITS, type Job, type JobQueue, type ListingMark, SCAN_LIMITS, type StepResult } from "../jobs/jobs.js";

/** The end of one agent run, as the worker reads it from the Agent SDK. */
export type AgentResult = {
  outcome: "done" | "max-turns" | "max-cost" | "error";
  turns: number;
  costUsd: number;
  /** One sentence for the page, when the outcome is `error`. */
  error: string | null;
};

export type AgentLimits = { maxTurns: number; maxBudgetUsd: number };

/** Runs `/scan` for one company in the vault, with the limits of a step. */
export type ScanAgent = (company: string, limits: AgentLimits) => Promise<AgentResult>;

/** Runs `/fit --listing <company>/<listing>` in the vault, with the limits of a fit analysis. */
export type FitAgent = (company: string, listing: string, limits: AgentLimits) => Promise<AgentResult>;

/** The day today, as the scan tools write it. */
export type Today = () => string;

/** What a sweep changed in the listings of a company. */
export function countChanges(before: ListingMark[], after: ListingMark[], day: string) {
  const old = new Map(before.map((mark) => [mark.slug, mark]));
  return {
    inScope: after.filter((mark) => mark.lastSeen === day).length,
    added: after.filter((mark) => !old.has(mark.slug)).length,
    closed: after.filter((mark) => old.get(mark.slug)?.state === "open" && mark.state !== "open").length,
  };
}

/**
 * Runs each step of a job that is not done, one after the other, and saves each step when it
 * ends. A step that is done stays done on a retry. See ADR-0029 and ADR-0031.
 */
export async function runJob(queue: JobQueue, job: Job, agent: ScanAgent, today: Today): Promise<Job> {
  let spent = job.steps.reduce((sum, step) => sum + (step.costUsd ?? 0), 0);
  for (const step of job.steps) {
    if (step.state !== "waiting") continue;
    if (spent >= SCAN_LIMITS.maxJobUsd) {
      await queue.finishStep(job.id, step.position, {
        state: "stopped",
        limit: "job-cost",
        turns: 0,
        costUsd: 0,
        inScope: null,
        added: null,
        closed: null,
        error: null,
        application: null,
      });
      continue;
    }
    await queue.startStep(job.id, step.position);
    const day = today();
    const before = await queue.listingMarks(step.company);
    let result: AgentResult;
    try {
      result = await agent(step.company, {
        maxTurns: SCAN_LIMITS.maxTurns,
        maxBudgetUsd: Math.min(SCAN_LIMITS.maxStepUsd, SCAN_LIMITS.maxJobUsd - spent),
      });
    } catch (error) {
      result = {
        outcome: "error",
        turns: 0,
        costUsd: 0,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    spent += result.costUsd;
    const counts = countChanges(before, await queue.listingMarks(step.company), day);
    const saved: StepResult = {
      state: result.outcome === "done" ? "done" : result.outcome === "error" ? "failed" : "stopped",
      limit: result.outcome === "max-turns" ? "turns" : result.outcome === "max-cost" ? "cost" : null,
      turns: result.turns,
      costUsd: result.costUsd,
      ...counts,
      error: result.outcome === "error" ? (result.error ?? "The scan could not finish.") : null,
      application: null,
    };
    await queue.finishStep(job.id, step.position, saved);
  }
  return queue.finish(job.id);
}

/** What happened to the agent, as a step saves it. */
function ending(result: AgentResult): Pick<StepResult, "state" | "limit"> {
  return {
    state: result.outcome === "done" ? "done" : result.outcome === "error" ? "failed" : "stopped",
    limit: result.outcome === "max-turns" ? "turns" : result.outcome === "max-cost" ? "cost" : null,
  };
}

/**
 * Runs the one step of a fit analysis. The analysis is done when the listing links to an
 * application, because `save_application` is the one write of `/fit` and links the listing in the
 * same step. A run that ends without that link made no application.
 */
export async function runFit(queue: JobQueue, job: Job, agent: FitAgent): Promise<Job> {
  const step = job.steps[0];
  if (!step || step.state !== "waiting" || !step.listing) return queue.finish(job.id);
  const before = await queue.listingApplication(step.company, step.listing);
  await queue.startStep(job.id, step.position);
  let result: AgentResult;
  try {
    result = await agent(step.company, step.listing, {
      maxTurns: FIT_LIMITS.maxTurns,
      maxBudgetUsd: FIT_LIMITS.maxUsd,
    });
  } catch (error) {
    result = { outcome: "error", turns: 0, costUsd: 0, error: error instanceof Error ? error.message : String(error) };
  }
  const application = await queue.listingApplication(step.company, step.listing);
  const made = application !== null && application !== before;
  const saved: StepResult = {
    ...(made ? { state: "done", limit: null } : ending(result)),
    turns: result.turns,
    costUsd: result.costUsd,
    inScope: null,
    added: null,
    closed: null,
    application: made ? application : null,
    error: made
      ? null
      : result.outcome === "error"
        ? (result.error ?? "The fit analysis could not finish.")
        : result.outcome === "done"
          ? "The fit analysis ended with no application."
          : null,
  };
  if (!made && result.outcome === "done") saved.state = "failed";
  await queue.finishStep(job.id, step.position, saved);
  return queue.finish(job.id);
}
