"use client";

import { useState } from "react";

// The features are docs/features/company-scan.md and docs/features/promote-a-listing.md.

/** A command to run in Claude Code on the Mac, with a button that copies it. See ADR-0035. */
export function CopyCommand({ label, command, testId }: { label: string; command: string; testId: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="flex flex-col gap-1" data-testid={testId}>
      <p className="text-muted-foreground text-xs">{label}</p>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <code
          className="min-w-0 break-all rounded-md border px-2 py-1 font-mono text-sm"
          data-testid={`${testId}-text`}
        >
          {command}
        </code>
        <button type="button" onClick={copy} className="rounded-md border px-3 py-1 font-medium text-sm hover:bg-muted">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </section>
  );
}
