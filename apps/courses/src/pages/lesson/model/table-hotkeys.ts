import type { Block, Chapter, ProseNode } from "@martins-monorepo/course-format";

const HOTKEYS = ["C", "Shift+C", "Alt+C", "Alt+Shift+C"] as const;

type TableHead = readonly string[];
export type TableHotkeys = ReadonlyMap<TableHead, (typeof HOTKEYS)[number]>;

function proseTables(nodes: readonly ProseNode[]): TableHead[] {
  return nodes.flatMap((node) => (node.type === "table" ? [node.head] : []));
}

function blockTables(block: Block): TableHead[] {
  switch (block.type) {
    case "prose": {
      return proseTables(block.nodes);
    }
    case "figure": {
      return [block.head];
    }
    case "scenario": {
      return block.stages.flatMap((stage) =>
        stage.type === "information" ? proseTables(stage.body) : [],
      );
    }
    case "find-bug": {
      return proseTables(block.explanation);
    }
    case "recall": {
      return proseTables(block.answer);
    }
    case "predict": {
      return proseTables(block.reasoning);
    }
    case "choose":
    case "classify":
    case "order": {
      return [];
    }
    default: {
      return block satisfies never;
    }
  }
}

export function tableHotkeys({ blocks }: Chapter): TableHotkeys {
  const heads = blocks.flatMap((block) => blockTables(block));
  return new Map(
    HOTKEYS.flatMap((hotkey, index) => {
      const head = heads[index];
      return head === undefined ? [] : [[head, hotkey] as const];
    }),
  );
}
