export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong"; children: readonly Inline[] }
  | { type: "emphasis"; children: readonly Inline[] };

export type ListItem = { text: string; children: readonly string[] };

export type ProseNode =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "quote"; text: string }
  | { type: "code"; text: string }
  | { type: "list"; ordered: boolean; items: readonly ListItem[] }
  | { type: "table"; head: readonly string[]; rows: readonly (readonly string[])[] };

const INLINE = /`([^`]+)`|\*\*(.+?)\*\*|\*(.+?)\*/gu;
const ORDERED = /^\d+\. /u;
const UNORDERED = /^- /u;
const NESTED = /^\s+(?:- |\d+\. )/u;
const HEADING = /^#{3,} /u;
const DIVIDER = /^:?-+:?$/u;

export function parseInline(source: string): Inline[] {
  const nodes: Inline[] = [];
  let end = 0;
  for (const match of source.matchAll(INLINE)) {
    if (match.index > end) {
      nodes.push({ type: "text", text: source.slice(end, match.index) });
    }
    const [whole, code, strong, emphasis] = match;
    if (code !== undefined) {
      nodes.push({ type: "code", text: code });
    } else if (strong !== undefined) {
      nodes.push({ type: "strong", children: parseInline(strong) });
    } else if (emphasis !== undefined) {
      nodes.push({ type: "emphasis", children: parseInline(emphasis) });
    }
    end = match.index + whole.length;
  }
  if (end < source.length) {
    nodes.push({ type: "text", text: source.slice(end) });
  }
  return nodes;
}

export function tableRows(lines: readonly string[]): string[][] {
  return lines
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .replace(/^\|/u, "")
        .replace(/\|\s*$/u, "")
        .split("|")
        .map((cell) => cell.trim()),
    )
    .filter((cells) => !cells.every((cell) => DIVIDER.test(cell)));
}

export function tableMarkdown({
  head,
  rows,
}: {
  head: readonly string[];
  rows: readonly (readonly string[])[];
}) {
  return [head, head.map(() => "---"), ...rows]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");
}

function takeWhile(lines: readonly string[], start: number, accepts: (line: string) => boolean) {
  let end = start;
  while (end < lines.length && accepts(lines[end] ?? "")) {
    end += 1;
  }
  return { taken: lines.slice(start, end), next: end };
}

function listItems(lines: readonly string[], marker: RegExp): ListItem[] {
  const items: { text: string; children: string[] }[] = [];
  for (const line of lines) {
    if (marker.test(line)) {
      items.push({ text: line.replace(marker, ""), children: [] });
    } else {
      items.at(-1)?.children.push(line.replace(NESTED, ""));
    }
  }
  return items;
}

function readNode(lines: readonly string[], start: number): { node: ProseNode; next: number } {
  const line = lines[start] ?? "";
  if (line.startsWith("```")) {
    const { taken, next } = takeWhile(lines, start + 1, (inner) => !inner.startsWith("```"));
    return { node: { type: "code", text: taken.join("\n") }, next: next + 1 };
  }
  for (const marker of [UNORDERED, ORDERED]) {
    if (marker.test(line)) {
      const { taken, next } = takeWhile(
        lines,
        start,
        (inner) => marker.test(inner) || NESTED.test(inner),
      );
      const items = listItems(taken, marker);
      return { node: { type: "list", ordered: marker === ORDERED, items }, next };
    }
  }
  if (line.startsWith("|")) {
    const { taken, next } = takeWhile(lines, start, (inner) => inner.startsWith("|"));
    const [head = [], ...rows] = tableRows(taken);
    return { node: { type: "table", head, rows }, next };
  }
  if (line.startsWith(">")) {
    const { taken, next } = takeWhile(lines, start, (inner) => inner.startsWith(">"));
    const text = taken.map((inner) => inner.replace(/^>\s?/u, "")).join(" ");
    return { node: { type: "quote", text }, next };
  }
  if (HEADING.test(line)) {
    return { node: { type: "heading", text: line.replace(HEADING, "") }, next: start + 1 };
  }
  return { node: { type: "paragraph", text: line.trim() }, next: start + 1 };
}

export function parseProse(lines: readonly string[]): ProseNode[] {
  const nodes: ProseNode[] = [];
  let index = 0;
  while (index < lines.length) {
    if ((lines[index] ?? "").trim() === "") {
      index += 1;
    } else {
      const { node, next } = readNode(lines, index);
      nodes.push(node);
      index = next;
    }
  }
  return nodes;
}
