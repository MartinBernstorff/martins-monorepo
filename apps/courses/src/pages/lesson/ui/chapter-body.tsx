import type { Block, Chapter } from "@martins-monorepo/course-format";
import { useState } from "react";

import { keyed } from "../../../shared/lib/index.ts";
import { tableHotkeys } from "../model/table-hotkeys.ts";
import { TableHotkeysContext } from "./copy-table-button.tsx";
import { Order, Predict, Recall } from "./production.tsx";
import { InlineText, Prose, TextTable } from "./prose.tsx";
import { Choose, Classify, FindBug } from "./recognition.tsx";
import { Scenario } from "./scenario.tsx";

export function ChapterBody({ chapter }: { chapter: Chapter }) {
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const current = chapter.blocks.findIndex(
    (block, index) => block.type !== "prose" && block.type !== "figure" && !done.has(index),
  );
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-balance font-heading font-semibold text-3xl leading-tight">
        <InlineText text={chapter.title} />
      </h1>
      <TableHotkeysContext value={tableHotkeys(chapter)}>
        {keyed(chapter.blocks, ({ type }) => type).map(({ key, item: block, index }) => (
          <ChapterBlock
            key={key}
            block={block}
            active={index === current}
            onDone={() => {
              setDone((previous) => new Set(previous).add(index));
            }}
          />
        ))}
      </TableHotkeysContext>
    </div>
  );
}

function ChapterBlock({
  block,
  active,
  onDone,
}: {
  block: Block;
  active: boolean;
  onDone: () => void;
}) {
  const props = { active, onDone };
  switch (block.type) {
    case "prose": {
      return <Prose nodes={block.nodes} />;
    }
    case "figure": {
      return (
        <figure className="flex flex-col gap-2">
          <TextTable head={block.head} rows={block.rows} />
          <figcaption className="max-w-[65ch] text-muted-foreground text-sm">
            <InlineText text={block.caption} />
          </figcaption>
        </figure>
      );
    }
    case "scenario": {
      return <Scenario exercise={block} {...props} />;
    }
    case "choose": {
      return <Choose exercise={block} {...props} />;
    }
    case "classify": {
      return <Classify exercise={block} {...props} />;
    }
    case "find-bug": {
      return <FindBug exercise={block} {...props} />;
    }
    case "recall": {
      return <Recall exercise={block} {...props} />;
    }
    case "order": {
      return <Order exercise={block} {...props} />;
    }
    case "predict": {
      return <Predict exercise={block} {...props} />;
    }
    default: {
      return block satisfies never;
    }
  }
}
