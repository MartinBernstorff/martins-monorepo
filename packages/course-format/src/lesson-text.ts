import type { Block, Chapter, Option, Stage } from "./lesson.ts";
import { parseInline } from "./prose.ts";
import type { Inline, ProseNode } from "./prose.ts";

function inlineText(node: Inline): string {
  return "children" in node ? node.children.map((child) => inlineText(child)).join("") : node.text;
}

export function plainText(source: string): string {
  return parseInline(source)
    .map((node) => inlineText(node))
    .join("");
}

function tableText(head: readonly string[], rows: readonly (readonly string[])[]) {
  return [head, ...rows].map((cells) => plainText(cells.join(" · ")));
}

function proseText(node: ProseNode): string[] {
  switch (node.type) {
    case "paragraph":
    case "heading":
    case "quote": {
      return [plainText(node.text)];
    }
    case "code": {
      return [node.text];
    }
    case "list": {
      return node.items.flatMap(({ text, children }) =>
        [text, ...children].map((line) => plainText(line)),
      );
    }
    case "table": {
      return tableText(node.head, node.rows);
    }
    default: {
      return node satisfies never;
    }
  }
}

function optionText({ text, consequence }: Option) {
  return [plainText(text), plainText(consequence)];
}

function stageText(stage: Stage) {
  return stage.type === "decide"
    ? [plainText(stage.question), ...stage.options.flatMap((option) => optionText(option))]
    : [plainText(stage.title), ...stage.body.flatMap((node) => proseText(node))];
}

function blockText(block: Block): string[] {
  switch (block.type) {
    case "prose": {
      return block.nodes.flatMap((node) => proseText(node));
    }
    case "figure": {
      return [
        plainText(block.caption),
        ...tableText(
          block.head,
          block.rows.map(({ cells }) => cells),
        ),
      ];
    }
    case "scenario": {
      return [plainText(block.role), ...block.stages.flatMap((stage) => stageText(stage))];
    }
    case "choose": {
      return [plainText(block.prompt), ...block.options.flatMap((option) => optionText(option))];
    }
    case "classify": {
      return [block.prompt, ...block.buckets, ...block.items.map(({ text }) => text)].map((text) =>
        plainText(text),
      );
    }
    case "find-bug": {
      return [
        plainText(block.prompt),
        block.code.join("\n"),
        ...block.explanation.flatMap((node) => proseText(node)),
      ];
    }
    case "recall": {
      return [plainText(block.prompt), ...block.answer.flatMap((node) => proseText(node))];
    }
    case "order": {
      return [block.prompt, ...block.steps].map((text) => plainText(text));
    }
    case "predict": {
      return [
        plainText(block.prompt),
        `${block.answer} ${block.unit}`.trim(),
        ...block.reasoning.flatMap((node) => proseText(node)),
      ];
    }
    default: {
      return block satisfies never;
    }
  }
}

export function chapterText({ blocks }: Chapter): string[] {
  return blocks.flatMap((block) => blockText(block));
}
