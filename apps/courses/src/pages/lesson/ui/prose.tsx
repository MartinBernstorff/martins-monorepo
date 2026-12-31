import { parseInline } from "@martins-monorepo/course-format";
import type { Inline, ProseNode } from "@martins-monorepo/course-format";
import { cn } from "@martins-monorepo/ui-lib";

import { keyed } from "../../../shared/lib/index.ts";
import { CopyTableButton } from "./copy-table-button.tsx";

function InlineNode({ node }: { node: Inline }) {
  switch (node.type) {
    case "text": {
      return node.text;
    }
    case "code": {
      return <code className="rounded bg-muted px-1 py-0.5 text-[0.9em]">{node.text}</code>;
    }
    case "strong": {
      return (
        <strong>
          <InlineNodes nodes={node.children} />
        </strong>
      );
    }
    case "emphasis": {
      return (
        <em>
          <InlineNodes nodes={node.children} />
        </em>
      );
    }
    default: {
      return node satisfies never;
    }
  }
}

function InlineNodes({ nodes }: { nodes: readonly Inline[] }) {
  return keyed(nodes, ({ type }) => type).map(({ key, item }) => (
    <InlineNode key={key} node={item} />
  ));
}

export function InlineText({ text }: { text: string }) {
  return <InlineNodes nodes={parseInline(text)} />;
}

export function TextTable({
  head,
  rows,
}: {
  head: readonly string[];
  rows: readonly { cells: readonly string[]; highlighted: boolean }[];
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead>
            <tr>
              {keyed(head, String).map(({ key, item: cell }) => (
                <th key={key} className="border-b py-1 pr-6 pl-2.5 text-left">
                  <InlineText text={cell} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keyed(rows, ({ cells }) => cells[0] ?? "").map(
              ({ key: rowKey, item: { cells, highlighted } }) => (
                <tr
                  key={rowKey}
                  className={cn(
                    highlighted && "bg-highlight font-semibold text-highlight-foreground",
                  )}
                >
                  {keyed(cells, String).map(({ key, item: cell }) => (
                    <td key={key} className="border-b py-1 pr-6 pl-2.5 align-top">
                      <InlineText text={cell} />
                    </td>
                  ))}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <CopyTableButton head={head} rows={rows.map(({ cells }) => cells)} />
    </div>
  );
}

function ProseBlock({ node }: { node: ProseNode }) {
  switch (node.type) {
    case "paragraph": {
      return (
        <p>
          <InlineText text={node.text} />
        </p>
      );
    }
    case "heading": {
      return (
        <h2 className="mt-2 font-heading font-semibold text-lg">
          <InlineText text={node.text} />
        </h2>
      );
    }
    case "quote": {
      return (
        <blockquote className="border-l-3 pl-3">
          <InlineText text={node.text} />
        </blockquote>
      );
    }
    case "code": {
      return (
        <pre className="overflow-x-auto rounded-lg border bg-muted p-3 text-sm">{node.text}</pre>
      );
    }
    case "list": {
      const List = node.ordered ? "ol" : "ul";
      return (
        <List
          className={cn("flex flex-col gap-1 pl-5", node.ordered ? "list-decimal" : "list-disc")}
        >
          {keyed(node.items, ({ text }) => text).map(({ key, item }) => (
            <li key={key}>
              <InlineText text={item.text} />
              {item.children.length > 0 ? (
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">
                  {keyed(item.children, String).map(({ key: childKey, item: child }) => (
                    <li key={childKey}>
                      <InlineText text={child} />
                    </li>
                  ))}
                </ul>
              ) : undefined}
            </li>
          ))}
        </List>
      );
    }
    case "table": {
      return (
        <TextTable
          head={node.head}
          rows={node.rows.map((cells) => ({ cells, highlighted: false }))}
        />
      );
    }
    default: {
      return node satisfies never;
    }
  }
}

export function Prose({ nodes }: { nodes: readonly ProseNode[] }) {
  return (
    <div className="flex max-w-[65ch] flex-col gap-3 leading-relaxed">
      {keyed(nodes, ({ type }) => type).map(({ key, item }) => (
        <ProseBlock key={key} node={item} />
      ))}
    </div>
  );
}
