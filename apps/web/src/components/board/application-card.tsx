import Link from "next/link";
import type { ApplicationSummary } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  DIRECTION_LABEL,
  DIRECTION_STYLE,
  REGION_LABEL,
  STATUS_LABEL,
  type Status,
  VERDICT_LABEL,
  VERDICT_STYLE,
  warningText,
} from "./labels";
import { CARD_DRAG_TYPE } from "./status-change";

const STATUSES = Object.keys(STATUS_LABEL) as Status[];

/**
 * One application on the board. The top of the card is a link to the page of the application.
 * The card can be dragged to a column, and its menu sets any status.
 */
export function ApplicationCard({
  application,
  onStatus,
}: {
  application: ApplicationSummary;
  onStatus: (slug: string, status: Status) => void;
}) {
  const { slug, company, title, region, status, verdict, direction, hasResume, warnings } = application;
  return (
    <li
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData(CARD_DRAG_TYPE, slug);
        event.dataTransfer.effectAllowed = "move";
        event.currentTarget.dataset.dragging = "";
      }}
      onDragEnd={(event) => {
        delete event.currentTarget.dataset.dragging;
      }}
      data-testid="board-card"
      data-slug={slug}
      className="relative cursor-grab rounded-lg border bg-card text-card-foreground shadow-xs transition-[border-color,box-shadow,opacity] duration-200 hover:border-ring hover:shadow-md active:cursor-grabbing data-[dragging]:opacity-40"
    >
      <Link
        href={`/applications/${slug}`}
        draggable={false}
        data-testid="application-card"
        data-slug={slug}
        className="flex flex-col gap-2 rounded-t-lg p-3 pb-2 outline-none focus-visible:ring-2"
      >
        <div>
          <p className="font-semibold text-base leading-snug" data-testid="card-company">
            {company ?? "No company"}
          </p>
          <p className="text-muted-foreground text-sm" data-testid="card-title">
            {title ?? "No title"}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline" data-testid="card-region">
            {region ? REGION_LABEL[region] : "No region"}
          </Badge>
          <Badge variant="outline" className={cn(verdict && VERDICT_STYLE[verdict])} data-testid="card-verdict">
            {verdict ? VERDICT_LABEL[verdict] : "No verdict"}
          </Badge>
          <Badge variant="outline" className={cn(direction && DIRECTION_STYLE[direction])} data-testid="card-direction">
            Direction: {direction ? DIRECTION_LABEL[direction].toLowerCase() : "none"}
          </Badge>
          <Badge
            variant={hasResume ? "secondary" : "outline"}
            className={cn(!hasResume && "text-muted-foreground")}
            data-testid="card-resume"
          >
            {hasResume ? "Resume" : "No resume"}
          </Badge>
        </div>
        {warnings.length > 0 ? (
          <ul className="flex flex-col gap-0.5 text-ctp-yellow text-xs" data-testid="card-warnings">
            {warnings.map((warning) => (
              <li key={warning.field}>Warning: {warningText(warning)}</li>
            ))}
          </ul>
        ) : null}
      </Link>
      <div className="px-3 pb-3">
        <label className="flex items-center gap-2 text-muted-foreground text-xs">
          Status
          <select
            value={status ?? ""}
            onChange={(event) => onStatus(slug, event.target.value as Status)}
            data-testid="card-status"
            className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-foreground text-xs"
          >
            {status ? null : (
              <option value="" disabled>
                No status
              </option>
            )}
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABEL[value]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </li>
  );
}
