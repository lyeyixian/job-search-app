"use client";

import { useRouter } from "next/navigation";
import { type DragEvent, useState, useTransition } from "react";
import type { ApplicationList, ApplicationSummary, GetApplicationsParams } from "@/api/client";
import { ApplicationCard } from "./application-card";
import { BoardFilters } from "./board-filters";
import { FINISHED_STATUSES, OPEN_STATUSES, STATUS_LABEL, type Status } from "./labels";
import { CARD_DRAG_TYPE, sendStatus, statusFailureText } from "./status-change";

type OnStatus = (slug: string, status: Status) => void;

/** The props that let a column or a group take a dropped card. */
function dropTarget(status: Status, onStatus: OnStatus) {
  return {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes(CARD_DRAG_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    },
    onDrop: (event: DragEvent) => {
      const slug = event.dataTransfer.getData(CARD_DRAG_TYPE);
      if (!slug) return;
      event.preventDefault();
      onStatus(slug, status);
    },
  };
}

function CardList({ applications, onStatus }: { applications: ApplicationSummary[]; onStatus: OnStatus }) {
  if (applications.length === 0) {
    return <p className="px-1 text-muted-foreground text-sm">No applications.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {applications.map((application) => (
        <ApplicationCard key={application.slug} application={application} onStatus={onStatus} />
      ))}
    </ul>
  );
}

function Count({ value }: { value: number }) {
  return (
    <span
      className="rounded-full bg-background px-2 py-0.5 text-muted-foreground text-xs tabular-nums"
      data-testid="count"
    >
      {value}
    </span>
  );
}

/**
 * The application board. The API gives the applications in card order, so the board only groups
 * them. A change of status moves the card at once. If the API does not save the change, the card
 * goes back and a message says so.
 */
export function Board({ list, chosen }: { list: ApplicationList; chosen: GetApplicationsParams }) {
  const router = useRouter();
  const [, startDrawing] = useTransition();
  // The changes that the page shows before the API answers, keyed by slug.
  const [pending, setPending] = useState<ReadonlyMap<string, Status>>(new Map());
  const [failure, setFailure] = useState<string | null>(null);

  const changeStatus: OnStatus = async (slug, status) => {
    const current = pending.get(slug) ?? list.applications.find((a) => a.slug === slug)?.status;
    if (current === status) return;
    setFailure(null);
    setPending((before) => new Map(before).set(slug, status));
    const code = await sendStatus(slug, status);
    if (code) setFailure(statusFailureText(code));
    // The page gets its data again, so the board shows what the API holds.
    startDrawing(() => router.refresh());
    setPending((before) => {
      const after = new Map(before);
      if (after.get(slug) === status) after.delete(slug);
      return after;
    });
  };

  const byStatus = new Map<Status, ApplicationSummary[]>(
    [...OPEN_STATUSES, ...FINISHED_STATUSES].map((status) => [status, []]),
  );
  const shown = list.applications.map((application) => {
    const status = pending.get(application.slug);
    return status ? { ...application, status } : application;
  });
  for (const application of shown) {
    // An application with no permitted status shows in the first column, with its warning.
    byStatus.get(application.status ?? "analyzed")?.push(application);
  }
  const cards = (status: Status) => byStatus.get(status) ?? [];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <BoardFilters choices={list.choices} chosen={chosen} />

      {failure ? (
        <p
          role="alert"
          className="rounded-lg border border-ctp-yellow/50 bg-ctp-yellow/20 px-3 py-2 text-ctp-yellow text-sm"
          data-testid="status-failed"
        >
          {failure}
        </p>
      ) : null}

      {/* On a phone a column is almost as wide as the screen, and a swipe goes to the next one. */}
      <div
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:snap-none md:grid-cols-4 md:overflow-visible md:px-0"
        data-testid="board-columns"
      >
        {OPEN_STATUSES.map((status) => (
          <section
            key={status}
            aria-labelledby={`column-${status}`}
            data-testid={`column-${status}`}
            {...dropTarget(status, changeStatus)}
            className="flex w-[85vw] max-w-sm shrink-0 snap-start flex-col gap-3 rounded-xl bg-muted p-3 md:w-auto md:max-w-none"
          >
            <div className="flex items-center justify-between px-1">
              <h2 id={`column-${status}`} className="font-semibold text-sm">
                {STATUS_LABEL[status]}
              </h2>
              <Count value={cards(status).length} />
            </div>
            <CardList applications={cards(status)} onStatus={changeStatus} />
          </section>
        ))}
      </div>

      <details className="group rounded-xl bg-muted p-3" data-testid="finished-group">
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 px-1 font-semibold text-sm">
          <span>Finished</span>
          {FINISHED_STATUSES.map((status) => (
            <span
              key={status}
              className="flex items-center gap-1.5 font-normal"
              data-testid={`finished-count-${status}`}
            >
              {STATUS_LABEL[status]} <Count value={cards(status).length} />
            </span>
          ))}
          <span className="ml-auto font-normal text-muted-foreground text-xs group-open:hidden">Show</span>
          <span className="ml-auto hidden font-normal text-muted-foreground text-xs group-open:inline">Hide</span>
        </summary>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {FINISHED_STATUSES.map((status) => (
            <section
              key={status}
              aria-labelledby={`group-${status}`}
              data-testid={`group-${status}`}
              {...dropTarget(status, changeStatus)}
              className="flex flex-col gap-2"
            >
              <h3 id={`group-${status}`} className="px-1 text-muted-foreground text-sm">
                {STATUS_LABEL[status]}
              </h3>
              <CardList applications={cards(status)} onStatus={changeStatus} />
            </section>
          ))}
        </div>
      </details>
    </div>
  );
}
