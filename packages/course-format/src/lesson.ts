import { TopicIdSchema, TopicTitleSchema } from "./course.ts";
import type { TopicId, TopicTitle } from "./course.ts";
import { parseProse, tableRows } from "./prose.ts";
import type { ProseNode } from "./prose.ts";

export type Option = { text: string; best: boolean; consequence: string };

export type Stage =
  | { type: "information"; title: string; body: readonly ProseNode[] }
  | { type: "decide"; question: string; options: readonly Option[] };

export type Exercise =
  | { type: "scenario"; role: string; stages: readonly Stage[] }
  | { type: "choose"; prompt: string; options: readonly Option[] }
  | {
      type: "classify";
      prompt: string;
      buckets: readonly string[];
      items: readonly { text: string; bucket: string }[];
    }
  | {
      type: "find-bug";
      prompt: string;
      code: readonly string[];
      bugLine: number | null;
      explanation: readonly ProseNode[];
    }
  | { type: "recall"; prompt: string; answer: readonly ProseNode[] }
  | { type: "order"; prompt: string; steps: readonly string[] }
  | {
      type: "predict";
      prompt: string;
      answer: number;
      unit: string;
      reasoning: readonly ProseNode[];
    };

export type Block =
  | { type: "prose"; nodes: readonly ProseNode[] }
  | {
      type: "figure";
      caption: string;
      head: readonly string[];
      rows: readonly { cells: readonly string[]; highlighted: boolean }[];
    }
  | Exercise;

export type Chapter = { title: string; blocks: readonly Block[] };

export type Idea = { id: TopicId; title: TopicTitle; question: string; parent: TopicId | null };

export type Problem = { line: number; message: string };

export type Lesson = {
  title: string;
  requires: readonly TopicId[];
  chapters: readonly Chapter[];
  ideas: readonly Idea[];
  problems: readonly Problem[];
};

type Component = {
  tag: string;
  attributes: ReadonlyMap<string, string>;
  body: readonly string[];
};

class MarkupError extends Error {}

const OPENING_TAG = /^<([A-Z]\w*)((?:\s+\w+="[^"]*")*)\s*>$/u;
const ANY_TAG = /^<\/?[A-Z]/u;
const ATTRIBUTE = /(\w+)="([^"]*)"/gu;
const OPTION = /^- \[([x ])\] (.+)$/u;
const CONSEQUENCE = /^\s+> ?/u;
const IDEA = /^((?: {2})*)- ([a-z0-9-]+): (.+?) \| (.+)$/u;
const FURTHEST_IDEA_DEPTH = 2;

function attribute(component: Component, name: string): string {
  const value = component.attributes.get(name);
  if (value === undefined || value === "") {
    throw new MarkupError(`<${component.tag}> needs ${name}`);
  }
  return value;
}

function parseOptions(tag: string, lines: readonly string[]): Option[] {
  const options: Option[] = [];
  for (const line of lines) {
    const match = OPTION.exec(line);
    const last = options.at(-1);
    if (match !== null) {
      options.push({ text: match[2] ?? "", best: match[1] === "x", consequence: "" });
    } else if (last !== undefined && CONSEQUENCE.test(line)) {
      last.consequence = `${last.consequence} ${line.replace(CONSEQUENCE, "")}`.trim();
    } else if (line.trim() !== "") {
      throw new MarkupError(`<${tag}> has a line that is neither an option nor a consequence`);
    }
  }
  if (options.length < 2) {
    throw new MarkupError(`<${tag}> needs at least two options`);
  }
  if (options.filter((option) => option.best).length !== 1) {
    throw new MarkupError(`<${tag}> needs exactly one [x] option`);
  }
  if (options.some((option) => option.consequence === "")) {
    throw new MarkupError(`<${tag}> needs a > consequence under every option`);
  }
  return options;
}

function sections(lines: readonly string[]) {
  const found: { title: string; lines: string[] }[] = [];
  let fenced = false;
  for (const line of lines) {
    if (line.startsWith("```")) {
      fenced = !fenced;
    }
    if (!fenced && line.startsWith("### ")) {
      found.push({ title: line.slice(4), lines: [] });
    } else if (found.length > 0) {
      found.at(-1)?.lines.push(line);
    } else if (line.trim() !== "") {
      throw new MarkupError("Text must follow a ### heading here");
    }
  }
  return found;
}

function parseScenario(component: Component): Exercise {
  const stages = sections(component.body).map(({ title, lines }): Stage => {
    if (title.startsWith("Decide: ")) {
      return {
        type: "decide",
        question: title.slice("Decide: ".length),
        options: parseOptions(component.tag, lines),
      };
    }
    return { type: "information", title, body: parseProse(lines) };
  });
  if (!stages.some((stage) => stage.type === "decide")) {
    throw new MarkupError("<Scenario> needs a Decide stage");
  }
  const last = stages.at(-1);
  if (last?.type !== "information" || !last.title.startsWith("Debrief")) {
    throw new MarkupError("<Scenario> must end with a Debrief");
  }
  return { type: "scenario", role: attribute(component, "role"), stages };
}

function parseClassify(component: Component): Exercise {
  const buckets = sections(component.body);
  if (buckets.length < 2 || buckets.some(({ lines }) => !lines.some((l) => l.startsWith("- ")))) {
    throw new MarkupError("<Classify> needs at least two ### buckets, each with items");
  }
  return {
    type: "classify",
    prompt: attribute(component, "prompt"),
    buckets: buckets.map(({ title }) => title),
    items: buckets.flatMap(({ title, lines }) =>
      lines
        .filter((line) => line.startsWith("- "))
        .map((line) => ({ text: line.slice(2), bucket: title })),
    ),
  };
}

function parseFindBug(component: Component): Exercise {
  const start = component.body.findIndex((line) => line.startsWith("```"));
  const end = component.body.findIndex((line, index) => index > start && line.startsWith("```"));
  if (start === -1 || end === -1) {
    throw new MarkupError("<FindBug> needs a code fence");
  }
  const code = component.body.slice(start + 1, end);
  const line = component.attributes.get("line") ?? "";
  const bugLine = line === "" ? null : Number(line);
  if (bugLine !== null && !(Number.isInteger(bugLine) && bugLine >= 1 && bugLine <= code.length)) {
    throw new MarkupError("<FindBug> line is outside the code");
  }
  return {
    type: "find-bug",
    prompt: attribute(component, "prompt"),
    code,
    bugLine,
    explanation: parseProse(component.body.slice(end + 1)),
  };
}

function parseOrder(component: Component): Exercise {
  const steps = component.body
    .filter((line) => /^\d+\. /u.test(line))
    .map((line) => line.replace(/^\d+\. /u, ""));
  if (steps.length < 2) {
    throw new MarkupError("<Order> needs at least two numbered steps");
  }
  return { type: "order", prompt: attribute(component, "prompt"), steps };
}

function parsePredict(component: Component): Exercise {
  const answer = Number(attribute(component, "answer"));
  if (!Number.isFinite(answer)) {
    throw new MarkupError("<Predict> answer must be a plain number");
  }
  return {
    type: "predict",
    prompt: attribute(component, "prompt"),
    answer,
    unit: component.attributes.get("unit") ?? "",
    reasoning: parseProse(component.body),
  };
}

function parseFigure(component: Component): Block {
  const [head = [], ...rows] = tableRows(component.body);
  if (rows.length === 0) {
    throw new MarkupError("<Figure> needs a table");
  }
  const highlighted = new Set((component.attributes.get("highlight") ?? "").split(",").map(Number));
  return {
    type: "figure",
    caption: attribute(component, "caption"),
    head,
    rows: rows.map((cells, index) => ({ cells, highlighted: highlighted.has(index + 1) })),
  };
}

const PARSERS: ReadonlyMap<string, (component: Component) => Block> = new Map([
  ["Scenario", parseScenario],
  [
    "Choose",
    (component: Component): Block => ({
      type: "choose",
      prompt: attribute(component, "prompt"),
      options: parseOptions(component.tag, component.body),
    }),
  ],
  ["Classify", parseClassify],
  ["FindBug", parseFindBug],
  [
    "Recall",
    (component: Component): Block => ({
      type: "recall",
      prompt: attribute(component, "prompt"),
      answer: parseProse(component.body),
    }),
  ],
  ["Order", parseOrder],
  ["Predict", parsePredict],
  ["Figure", parseFigure],
]);

function parseIdeas(lines: readonly string[]): Idea[] {
  const ideas: Idea[] = [];
  const ancestors: TopicId[] = [];
  let furthest = 0;
  for (const line of lines.filter((candidate) => candidate.trim() !== "")) {
    const match = IDEA.exec(line);
    const id = TopicIdSchema.safeParse(match?.[2]);
    const title = TopicTitleSchema.safeParse(match?.[3]);
    const depth = (match?.[1]?.length ?? 0) / 2;
    if (match === null || !id.success || !title.success || depth > ancestors.length) {
      throw new MarkupError(`<Next> has a malformed idea: ${line.trim()}`);
    }
    ancestors.length = depth;
    ideas.push({
      id: id.data,
      title: title.data,
      question: match[4] ?? "",
      parent: ancestors.at(-1) ?? null,
    });
    ancestors.push(id.data);
    furthest = Math.max(furthest, depth);
  }
  if (furthest < FURTHEST_IDEA_DEPTH) {
    throw new MarkupError("<Next> must reach at least three steps out");
  }
  return ideas;
}

function rejectNestedComponents(component: Component) {
  let fenced = false;
  for (const line of component.body) {
    if (line.startsWith("```")) {
      fenced = !fenced;
    } else if (!fenced && ANY_TAG.test(line)) {
      throw new MarkupError(`<${component.tag}> cannot contain another component`);
    }
  }
}

function readFrontmatter(lines: readonly string[]) {
  const values = new Map<string, string>();
  const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
  for (const line of lines.slice(1, Math.max(end, 1))) {
    const colon = line.indexOf(":");
    if (colon > 0) {
      values.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
    }
  }
  return { values, bodyStart: end + 1 };
}

function proseEnd(lines: readonly string[], start: number): number {
  let fenced = false;
  let index = start;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (!fenced && (ANY_TAG.test(line) || line.startsWith("## "))) {
      return index;
    }
    if (line.startsWith("```")) {
      fenced = !fenced;
    }
    index += 1;
  }
  return index;
}

export function parseLesson(source: string): Lesson {
  const lines = source.split(/\r?\n/u);
  const { values, bodyStart } = readFrontmatter(lines);
  const chapters: { title: string; blocks: Block[] }[] = [];
  const problems: Problem[] = [];
  let ideas: Idea[] | null = null;
  const title = values.get("title") ?? "";
  if (title === "") {
    problems.push({ line: 1, message: "The frontmatter needs a title" });
  }

  const addBlock = (block: Block, line: number) => {
    const chapter = chapters.at(-1);
    if (chapter === undefined) {
      problems.push({ line, message: "Content must follow a ## chapter heading" });
    } else {
      chapter.blocks.push(block);
    }
  };

  const readComponent = (start: number): number => {
    const match = OPENING_TAG.exec(lines[start] ?? "");
    const tag = match?.[1];
    if (match === null || tag === undefined) {
      throw new MarkupError(`Malformed tag: ${lines[start] ?? ""}`);
    }
    const end = lines.indexOf(`</${tag}>`, start);
    if (end === -1) {
      throw new MarkupError(`<${tag}> is never closed`);
    }
    const component: Component = {
      tag,
      attributes: new Map(
        [...(match[2] ?? "").matchAll(ATTRIBUTE)].map((pair) => [pair[1] ?? "", pair[2] ?? ""]),
      ),
      body: lines.slice(start + 1, end),
    };
    try {
      rejectNestedComponents(component);
      if (tag === "Next") {
        ideas = parseIdeas(component.body);
      } else {
        const parse = PARSERS.get(tag);
        if (parse === undefined) {
          throw new MarkupError(
            `Unknown component <${tag}>. Known: ${[...PARSERS.keys(), "Next"].join(", ")}`,
          );
        }
        addBlock(parse(component), start + 1);
      }
    } catch (error) {
      if (!(error instanceof MarkupError)) {
        throw error;
      }
      problems.push({ line: start + 1, message: error.message });
    }
    return end + 1;
  };

  let index = bodyStart;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "") {
      index += 1;
    } else if (line.startsWith("## ")) {
      chapters.push({ title: line.slice(3), blocks: [] });
      index += 1;
    } else if (ANY_TAG.test(line)) {
      try {
        index = readComponent(index);
      } catch (error) {
        if (!(error instanceof MarkupError)) {
          throw error;
        }
        problems.push({ line: index + 1, message: error.message });
        index += 1;
      }
    } else {
      const end = proseEnd(lines, index);
      addBlock({ type: "prose", nodes: parseProse(lines.slice(index, end)) }, index + 1);
      index = end;
    }
  }

  if (chapters.length === 0) {
    problems.push({ line: 1, message: "A lesson needs at least one ## chapter" });
  }
  if (ideas === null && !problems.some(({ message }) => message.startsWith("<Next>"))) {
    problems.push({ line: lines.length, message: "A lesson must end with <Next>" });
  }
  const requires = (values.get("requires") ?? "")
    .split(",")
    .map((id) => TopicIdSchema.safeParse(id.trim()))
    .flatMap((result) => (result.success ? [result.data] : []));
  return { title, requires, chapters, ideas: ideas ?? [], problems };
}
