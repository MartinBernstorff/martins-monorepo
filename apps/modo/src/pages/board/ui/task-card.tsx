import { isSnoozed, tagsOf, taskDestination } from "@martins-monorepo/modo-model";
import type { TagGroup, Task, UrlPattern } from "@martins-monorepo/modo-model";
import {
  Badge,
  Button,
  ContextMenu,
  ContextMenuSeparator,
  ContextMenuTrigger,
  HotkeyContextMenuItem,
  HotkeyContextMenuPopup,
  cn,
} from "@martins-monorepo/ui-lib";
import { ClockIcon, ExternalLinkIcon, NotebookTextIcon, PencilIcon } from "lucide-react";
import { Fragment } from "react";

import { formatSnooze } from "../model/snooze-time.ts";
import { TAG_TINTS } from "./tag-colors.tsx";
import { taskActions } from "./task-actions.ts";
import type { TaskActionId } from "./task-actions.ts";

const COVERS_CARD =
  "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring";

function CardTitle({
  task,
  urlPattern,
  onEdit,
}: {
  task: Task;
  urlPattern: UrlPattern;
  onEdit: () => void;
}) {
  const destination = taskDestination(task, urlPattern);
  const className = cn("line-clamp-3 min-w-0 wrap-anywhere text-left", COVERS_CARD);
  if (destination === null) {
    return (
      <button type="button" className={cn("cursor-pointer", className)} onClick={onEdit}>
        {task.title}
      </button>
    );
  }
  const isWebPage = /^https?:/iu.test(destination);
  return (
    <a
      href={destination}
      draggable={false}
      className={className}
      {...(isWebPage ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      {task.title}
    </a>
  );
}

export function TaskCard({
  task,
  urlPattern,
  tagGroups,
  now,
  className,
  onAction,
}: {
  task: Task;
  urlPattern: UrlPattern;
  tagGroups: readonly TagGroup[];
  now: Date;
  className?: string | undefined;
  onAction: (action: TaskActionId, task: Task) => void;
}) {
  const snoozed = isSnoozed(task, now);
  const tags = tagsOf(tagGroups, task.tagIds);
  return (
    <ContextMenu>
      <ContextMenuTrigger
        className={cn(
          "relative flex items-start gap-2 rounded-lg border bg-card p-3 text-card-foreground text-sm shadow-xs/5 hover:border-ring",
          snoozed && "border-dashed bg-transparent",
          className,
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <CardTitle
            task={task}
            urlPattern={urlPattern}
            onEdit={() => {
              onAction("edit", task);
            }}
          />
          {tags.length === 0 ? undefined : (
            <span className="flex flex-wrap gap-1">
              {tags.map(({ id, title, color }) => (
                <Badge
                  key={id}
                  variant="secondary"
                  size="sm"
                  className={cn("max-w-full", TAG_TINTS[color])}
                >
                  <span className="truncate">{title}</span>
                </Badge>
              ))}
            </span>
          )}
          {snoozed && task.snoozedUntil !== null ? (
            <span className="flex items-center gap-1 text-muted-foreground text-xs">
              <ClockIcon aria-hidden="true" className="size-3" />
              Until {formatSnooze(task.snoozedUntil, now)}
            </span>
          ) : undefined}
        </div>
        {task.notes === "" ? undefined : (
          <NotebookTextIcon
            aria-label="Has notes"
            className="mt-0.5 size-3.5 shrink-0 opacity-40"
          />
        )}
        {task.link === null ? undefined : (
          <ExternalLinkIcon
            aria-label="Has a link"
            className="mt-0.5 size-3.5 shrink-0 opacity-40"
          />
        )}
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={`Edit ${task.title}`}
          className="z-1 hidden pointer-coarse:inline-flex"
          onClick={() => {
            onAction("edit", task);
          }}
        >
          <PencilIcon />
        </Button>
      </ContextMenuTrigger>
      <HotkeyContextMenuPopup aria-label={task.title} className="w-72">
        {taskActions(task, now).map(({ id, hotkey, label }) => (
          <Fragment key={id}>
            {id === "delete" ? <ContextMenuSeparator /> : undefined}
            <HotkeyContextMenuItem
              hotkey={hotkey}
              variant={id === "delete" ? "destructive" : "default"}
              onClick={() => {
                onAction(id, task);
              }}
            >
              {label}
            </HotkeyContextMenuItem>
          </Fragment>
        ))}
      </HotkeyContextMenuPopup>
    </ContextMenu>
  );
}
