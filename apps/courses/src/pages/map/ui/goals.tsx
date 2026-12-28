import type { Topic, TopicId } from "@martins-monorepo/course-format";
import { Button, HotkeyButton } from "@martins-monorepo/ui-lib";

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
    <section aria-label="Goals" className="flex min-h-9 items-start justify-between gap-4">
      {goals.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Make a topic a goal to see only your lessons and the way there.
        </p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-2">
            {goals.map(({ id, title }) => (
              <li key={id}>
                <Button
                  variant="outline"
                  size="sm"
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
            className="shrink-0"
            variant="ghost"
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
