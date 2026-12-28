import type { Topic, TopicId } from "@martins-monorepo/course-format";
import { HotkeyButton, PickerPopover } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { countOf } from "../model/progress.ts";

export function SetAside({
  topics,
  onPutBack,
}: {
  topics: readonly Topic[];
  onPutBack: (topicId: TopicId) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [anchor, setAnchor] = useState<Element | null>(null);
  if (topics.length === 0) {
    return;
  }
  return (
    <section aria-label="Set aside" className="flex items-center justify-between gap-4">
      <p className="text-muted-foreground text-sm">
        You set aside {countOf(topics.length, "topic")}.
      </p>
      <span ref={setAnchor} className="shrink-0">
        <HotkeyButton
          variant="outline"
          size="sm"
          hotkey="P"
          onClick={() => {
            setIsOpen(true);
          }}
        >
          Put back
        </HotkeyButton>
      </span>
      <PickerPopover
        open={isOpen}
        onOpenChange={setIsOpen}
        anchor={anchor}
        placeholder="Put a topic back"
        options={topics.map(({ id, title }) => ({ value: id, label: title }))}
        selected={[]}
        onPick={onPutBack}
      />
    </section>
  );
}
