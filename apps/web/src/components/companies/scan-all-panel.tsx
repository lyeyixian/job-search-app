"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ScanAll } from "@/api/client";
import { dollars, minutes } from "./scan-panel";

// The feature is docs/features/company-scan.md, criteria 8 to 12.

// Web decides what to show from the code of the error, not from its text.
function failureText(code: string): string {
  switch (code) {
    case "scan_running":
      return "A scan of all companies is already waiting or running.";
    case "nothing_to_scan":
      return "No company needs a scan today.";
    case "api_unreachable":
      return "The scan did not start. The API cannot be reached.";
    default:
      return "The scan did not start.";
  }
}

/** The companies whose scan ended in the state, with a link to each listings page. */
function Ended({
  scan,
  state,
  label,
  names,
}: {
  scan: ScanAll;
  state: "stopped" | "failed";
  label: string;
  names: Record<string, string>;
}) {
  const companies = scan.companies.filter((company) => company.state === state);
  if (companies.length === 0) return null;
  return (
    <p className="text-sm" data-testid={`scan-all-${state}`}>
      <span className="text-muted-foreground">{label}: </span>
      {companies.map(({ company }, index) => (
        <span key={company}>
          {index > 0 ? ", " : null}
          <Link href={`/companies/${company}`} className="underline underline-offset-2">
            {names[company] ?? company}
          </Link>
        </span>
      ))}
    </p>
  );
}

/** `Scan all`, and the newest scan of all companies as it runs. */
export function ScanAllPanel({ latest, names }: { latest: ScanAll | null; names: Record<string, string> }) {
  const router = useRouter();
  const [scan, setScan] = useState<ScanAll | null>(latest);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const ended = useRef(latest?.ended ?? 0);

  const id = scan?.id;
  const running = scan?.state === "running";

  // Follow the scan until each company ended. The stream sends the whole scan on each change.
  useEffect(() => {
    if (!id || !running) return;
    const source = new EventSource(`/api/scans/all/${id}/events`);
    source.addEventListener("scan", (event) => {
      const next: ScanAll = JSON.parse((event as MessageEvent<string>).data);
      setScan(next);
      if (next.state === "done") source.close();
      // The rows of the companies come from the server. They change each time one company ends.
      if (next.ended !== ended.current) {
        ended.current = next.ended;
        router.refresh();
      }
    });
    return () => source.close();
  }, [id, running, router]);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const response = await fetch("/api/scans/all", { method: "POST" });
      const data: { code?: unknown } = await response.json();
      if (response.status === 202) {
        const next = data as ScanAll;
        ended.current = next.ended;
        setScan(next);
      } else {
        setError(failureText(typeof data.code === "string" ? data.code : "internal_error"));
      }
    } catch {
      setError(failureText("api_unreachable"));
    } finally {
      setStarting(false);
    }
  }

  const total = scan?.companies.length ?? 0;
  const length =
    scan?.startedAt && scan.finishedAt ? minutes(scan.startedAt, Date.parse(scan.finishedAt)) : "0 minutes";

  return (
    <section className="flex flex-col gap-2" aria-labelledby="scan-all-heading" data-testid="scan-all">
      <h2 id="scan-all-heading" className="sr-only">
        Scan all companies
      </h2>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {running ? null : (
          <button
            type="button"
            onClick={start}
            disabled={starting}
            className="rounded-md border bg-primary px-3 py-1.5 font-medium text-primary-foreground text-sm disabled:opacity-50"
          >
            Scan all
          </button>
        )}
        {scan ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-live="polite">
            {running ? (
              <>
                <span className="rounded-md border px-2 py-0.5 font-medium" data-testid="scan-all-progress">
                  Scanning {scan.ended} of {total} {total === 1 ? "company" : "companies"}
                </span>
                <span data-testid="scan-all-cost">{dollars(scan.costUsd)} so far</span>
              </>
            ) : (
              <>
                <span className="rounded-md border px-2 py-0.5 font-medium" data-testid="scan-all-state">
                  Done
                </span>
                <span data-testid="scan-all-counts">
                  {scan.swept} of {total} {total === 1 ? "company" : "companies"} swept, {scan.added} new, {scan.closed}{" "}
                  closed
                </span>
                <span data-testid="scan-all-cost">
                  {dollars(scan.costUsd)}, {length}
                </span>
              </>
            )}
          </p>
        ) : null}
      </div>
      {scan && !running ? (
        <>
          <Ended scan={scan} state="stopped" label="Stopped at a limit" names={names} />
          <Ended scan={scan} state="failed" label="Failed" names={names} />
        </>
      ) : null}
      {error ? (
        <p className="text-destructive text-sm" role="alert" data-testid="scan-all-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
