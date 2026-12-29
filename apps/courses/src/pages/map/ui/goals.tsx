import type { Topic, TopicId } from "@martins-monorepo/course-format";
import { Button, HotkeyButton, cn } from "@martins-monorepo/ui-lib";

import { MAP_CONTROL } from "./map-control.ts";

export function Goals({
  topics,
  showsAll,
  onShowsAllChange,
  onSelect,
}: {
  topics: readonly Topic[];
  showsAll: boolean;
  onShowsAllChange: (showsAll: boolean) => void;
  onSelect: (topicId: TopicId) => void;
}) {
  const goals = topics.filter(({ goal }) => goal);
  return (
    <section
      aria-label="Goals"
      className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-4"
    >
      {goals.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Make a topic a goal to see only your lessons and the way there.
        </p>
      ) : (
        <>
          <ul className="pointer-events-auto flex min-w-0 gap-2 overflow-x-auto p-px">
            {goals.map(({ id, title }) => (
              <li key={id}>
                <Button
                  variant="outline"
                  size="sm"
                  className={MAP_CONTROL}
                  onClick={() => {
                    onSelect(id);
                  }}
                >
                  ★ {title}
                </Button>
              </li>
            ))}
          </ul>
          <HotkeyButton
            className={cn("pointer-events-auto", MAP_CONTROL)}
            variant="outline"
            size="sm"
            hotkey="A"
            onClick={() => {
              onShowsAllChange(!showsAll);
            }}
          >
            {showsAll ? "Only the way there" : "Show all topics"}
          </HotkeyButton>
        </>
      )}
    </section>
  );
}
