"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Job, JobStep } from "@/api/client";

// The feature is docs/features/company-scan.md.

const ENDED = new Set<Job["state"]>(["done", "stopped", "failed"]);

const STATE_LABEL: Record<Job["state"], string> = {
  waiting: "Waiting",
  running: "Scanning",
  done: "Done",
  stopped: "Stopped at a limit",
  failed: "Failed",
};

const LIMIT_TEXT: Record<NonNullable<JobStep["limit"]>, string> = {
  turns: "The scan reached 60 turns.",
  cost: "The scan reached a cost of $3.",
  "job-cost": "The job reached a cost of $10.",
};

export function minutes(from: string, to: number): string {
  const n = Math.max(0, Math.floor((to - Date.parse(from)) / 60_000));
  return n === 1 ? "1 minute" : `${n} minutes`;
}

export function dollars(value: number | null): string {
  return `$${(value ?? 0).toFixed(2)}`;
}

// Web decides what to show from the code of the error, not from its text.
function failureText(code: string): string {
  switch (code) {
    case "scan_running":
      return "A scan of this company is already waiting or running.";
    case "needs_browser":
      return "Scan this job board from Claude Code on your Mac.";
    case "api_unreachable":
      return "The scan did not start. The API cannot be reached.";
    default:
      return "The scan did not start.";
  }
}

/** The details of a scan after its label. */
function Details({ job, step, now }: { job: Job; step: JobStep | undefined; now: number }) {
  if (job.state === "waiting") return null;
  if (job.state === "running") {
    return <span data-testid="scan-minutes">{minutes(job.startedAt ?? job.createdAt, now)}</span>;
  }
  if (job.state === "failed") {
    return <span data-testid="scan-reason">{step?.error ?? "The scan could not finish."}</span>;
  }
  const length = job.startedAt && job.finishedAt ? minutes(job.startedAt, Date.parse(job.finishedAt)) : "0 minutes";
  const cost = (
    <span data-testid="scan-cost">
      {dollars(step?.costUsd ?? null)}, {length}
    </span>
  );
  if (job.state === "stopped") {
    return (
      <>
        <span data-testid="scan-limit">{step?.limit ? LIMIT_TEXT[step.limit] : "The scan reached a limit."}</span>
        {cost}
      </>
    );
  }
  return (
    <>
      <span data-testid="scan-counts">
        {step?.inScope ?? 0} in scope, {step?.added ?? 0} new, {step?.closed ?? 0} closed
      </span>
      {cost}
    </>
  );
}

/** `Scan now`, and the newest scan of the company as it runs. */
export function ScanPanel({
  company,
  needsBrowser,
  latest,
}: {
  company: string;
  needsBrowser: boolean;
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
        // The listings and the sweeps on the page come from the server.
        router.refresh();
      }
    });
    return () => source.close();
  }, [id, running, router]);

  // The minutes since the start change while the scan runs.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [running]);

  if (needsBrowser) {
    return (
      <p className="text-muted-foreground text-sm" data-testid="scan-needs-browser">
        Scan this job board from Claude Code on your Mac.
      </p>
    );
  }

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const response = await fetch(`/api/companies/${encodeURIComponent(company)}/scans`, { method: "POST" });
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

  const step = job?.steps.find((s) => s.company === company) ?? job?.steps[0];

  return (
    <section className="flex flex-col gap-2" aria-labelledby="scan-heading" data-testid="company-scan">
      <h2 id="scan-heading" className="sr-only">
        Scan
      </h2>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {running ? null : (
          <button
            type="button"
            onClick={start}
            disabled={starting}
            className="rounded-md border bg-primary px-3 py-1.5 font-medium text-primary-foreground text-sm disabled:opacity-50"
          >
            Scan now
          </button>
        )}
        {job ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-live="polite">
            <span className="rounded-md border px-2 py-0.5 font-medium" data-testid="scan-state">
              {STATE_LABEL[job.state]}
            </span>
            <Details job={job} step={step} now={now} />
          </p>
        ) : null}
      </div>
      {error ? (
        <p className="text-destructive text-sm" role="alert" data-testid="scan-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
