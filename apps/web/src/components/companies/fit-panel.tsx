"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Job, JobStep, Listing } from "@/api/client";
import { DIRECTION_LABEL, VERDICT_LABEL } from "@/components/board/labels";

// The feature is docs/features/promote-a-listing.md.

const ENDED = new Set<Job["state"]>(["done", "stopped", "failed"]);

const STATE_LABEL: Record<Job["state"], string> = {
  waiting: "Waiting",
  running: "Analyzing",
  done: "Done",
  stopped: "Stopped at a limit",
  failed: "Failed",
};

const LIMIT_TEXT: Record<NonNullable<JobStep["limit"]>, string> = {
  turns: "The fit analysis reached 100 turns.",
  cost: "The fit analysis reached a cost of $3.",
  "job-cost": "The fit analysis reached a cost of $3.",
};

function minutes(from: string, to: number): string {
  const n = Math.max(0, Math.floor((to - Date.parse(from)) / 60_000));
  return n === 1 ? "1 minute" : `${n} minutes`;
}

// Web decides what to show from the code of the error, not from its text.
function failureText(code: string): string {
  switch (code) {
    case "fit_running":
      return "A fit analysis of this listing is already waiting or running.";
    case "already_promoted":
      return "This listing already has an application.";
    case "listing_closed":
      return "This listing is closed.";
    case "api_unreachable":
      return "The fit analysis did not start. The API cannot be reached.";
    default:
      return "The fit analysis did not start.";
  }
}

/** The details of a fit analysis after its label. */
function Details({ job, application, now }: { job: Job; application: Listing["application"]; now: number }) {
  const step = job.steps[0];
  if (job.state === "waiting") return null;
  if (job.state === "running") {
    return <span data-testid="fit-minutes">{minutes(job.startedAt ?? job.createdAt, now)}</span>;
  }
  if (job.state === "failed") {
    return <span data-testid="fit-reason">{step?.error ?? "The fit analysis could not finish."}</span>;
  }
  const length = job.startedAt && job.finishedAt ? minutes(job.startedAt, Date.parse(job.finishedAt)) : "0 minutes";
  const cost = (
    <span data-testid="fit-cost">
      ${(step?.costUsd ?? 0).toFixed(2)}, {length}
    </span>
  );
  if (job.state === "stopped") {
    return (
      <>
        <span data-testid="fit-limit">
          {step?.limit ? LIMIT_TEXT[step.limit] : "The fit analysis reached a limit."}
        </span>
        {cost}
      </>
    );
  }
  // The new application comes from the server after the refresh of the page.
  const made = application && application.slug === step?.application ? application : null;
  return (
    <>
      {made ? (
        <span data-testid="fit-result">
          {made.verdict ? VERDICT_LABEL[made.verdict] : "No verdict"},{" "}
          {made.direction ? DIRECTION_LABEL[made.direction] : "no direction"}
        </span>
      ) : null}
      {cost}
    </>
  );
}

/** `Create application`, and the newest fit analysis of the listing as it runs. */
export function FitPanel({
  company,
  slug,
  closed,
  application,
  latest,
}: {
  company: string;
  slug: string;
  closed: boolean;
  application: Listing["application"];
  latest: Job | null;
}) {
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(latest);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const id = job?.id;
  const running = job !== null && !ENDED.has(job.state);

  // Follow the job until it ends. The stream sends the whole job on each change.
  useEffect(() => {
    if (!id || !running) return;
    const source = new EventSource(`/api/jobs/${id}/events`);
    source.addEventListener("job", (event) => {
      const next: Job = JSON.parse((event as MessageEvent<string>).data);
      setJob(next);
      if (ENDED.has(next.state)) {
        source.close();
        // The link to the new application comes from the server.
        router.refresh();
      }
    });
    return () => source.close();
  }, [id, running, router]);

  // The minutes since the start change while the fit analysis runs.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [running]);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/companies/${encodeURIComponent(company)}/listings/${encodeURIComponent(slug)}/fits`,
        { method: "POST" },
      );
      const data: { code?: unknown } = await response.json();
      if (response.status === 202) {
        setNow(Date.now());
        setJob(data as Job);
      } else {
        setError(failureText(typeof data.code === "string" ? data.code : "internal_error"));
      }
    } catch {
      setError(failureText("api_unreachable"));
    } finally {
      setStarting(false);
    }
  }

  const canStart = !closed && !application && !running;
  if (!canStart && !job) return null;

  return (
    <section className="flex flex-col gap-2" aria-labelledby="fit-heading" data-testid="listing-fit">
      <h2 id="fit-heading" className="sr-only">
        Fit analysis
      </h2>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {canStart ? (
          <button
            type="button"
            onClick={start}
            disabled={starting}
            className="rounded-md border bg-primary px-3 py-1.5 font-medium text-primary-foreground text-sm disabled:opacity-50"
          >
            Create application
          </button>
        ) : null}
        {job ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-live="polite">
            <span className="rounded-md border px-2 py-0.5 font-medium" data-testid="fit-state">
              {STATE_LABEL[job.state]}
            </span>
            <Details job={job} application={application} now={now} />
          </p>
        ) : null}
      </div>
      {error ? (
        <p className="text-destructive text-sm" role="alert" data-testid="fit-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
