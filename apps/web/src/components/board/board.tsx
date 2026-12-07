"use client";

import { useRouter } from "next/navigation";
import { type DragEvent, useOptimistic, useRef, useState, useTransition } from "react";
import type { ApplicationList, ApplicationSummary, GetApplicationsParams } from "@/api/client";
import { ApplicationCard } from "./application-card";
import { BoardFilters } from "./board-filters";
import { FINISHED_STATUSES, OPEN_STATUSES, STATUS_LABEL, type Status } from "./labels";
import { CARD_DRAG_TYPE, sendStatus, statusFailureText } from "./status-change";
import { useCardMotion } from "./use-card-motion";

type OnStatus = (slug: string, status: Status) => void;

/**
 * The props that let a column or a group take a dropped card. While a card is over it, the target
 * has `data-drop-target`, which its classes use for a highlight.
 */
function dropTarget(status: Status, onStatus: OnStatus) {
  return {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!event.dataTransfer.types.includes(CARD_DRAG_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      event.currentTarget.dataset.dropTarget = "";
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      // A move onto a card inside the target is not a leave.
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      delete event.currentTarget.dataset.dropTarget;
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      delete event.currentTarget.dataset.dropTarget;
      const slug = event.dataTransfer.getData(CARD_DRAG_TYPE);
      if (!slug) return;
      event.preventDefault();
      onStatus(slug, status);
    },
  };
}

const DROP_HIGHLIGHT =
  "transition-[background-color,box-shadow] duration-200 data-[drop-target]:bg-secondary data-[drop-target]:ring-2 data-[drop-target]:ring-ring";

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
  const [, startChange] = useTransition();
  // The board shows a change at once. React keeps the change until the whole transition ends,
  // which is after the page has its new data, so the card does not go back for a moment.
  const [shown, showStatus] = useOptimistic(
    list.applications,
    (applications, change: { slug: string; status: Status }) =>
      applications.map((application) =>
        application.slug === change.slug ? { ...application, status: change.status } : application,
      ),
  );
  const [failure, setFailure] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const captureCards = useCardMotion(boardRef);

  const changeStatus: OnStatus = (slug, status) => {
    if (shown.find((application) => application.slug === slug)?.status === status) return;
    setFailure(null);
    captureCards();
    startChange(async () => {
      showStatus({ slug, status });
      const code = await sendStatus(slug, status);
      // The page gets its data again, so the board shows what the API holds. An update after an
      // await needs its own startTransition to stay in this transition.
      startChange(() => {
        if (code) {
          // The card slides back to where it was.
          captureCards();
          setFailure(statusFailureText(code));
        }
        router.refresh();
      });
    });
  };

  const byStatus = new Map<Status, ApplicationSummary[]>(
    [...OPEN_STATUSES, ...FINISHED_STATUSES].map((status) => [status, []]),
  );
  for (const application of shown) {
    // An application with no permitted status shows in the first column, with its warning.
    byStatus.get(application.status ?? "analyzed")?.push(application);
  }
  const cards = (status: Status) => byStatus.get(status) ?? [];

  return (
    <div ref={boardRef} className="flex min-w-0 flex-col gap-4">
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
            className={`flex w-[85vw] max-w-sm shrink-0 snap-start flex-col gap-3 rounded-xl bg-muted p-3 md:w-auto md:max-w-none ${DROP_HIGHLIGHT}`}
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
              className={`flex flex-col gap-2 rounded-lg p-1 ${DROP_HIGHLIGHT}`}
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
