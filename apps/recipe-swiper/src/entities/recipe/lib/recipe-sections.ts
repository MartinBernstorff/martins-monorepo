import { RecipeTextSchema, type RecipeText } from "@/shared/api";
import { recipeLines } from "./recipe-lines";

export type RecipeSection = {
  name: RecipeText | null;
  lines: RecipeText[];
};

const SECTION_LINE = /^sub recipe:(?<name>.*)$/iu;
const COLON_LINE = /^[*_]*(?<name>[^:]{1,40}):[*_]*$/u;

function sectionName(line: RecipeText): RecipeText | null {
  const name = SECTION_LINE.exec(line)?.groups?.["name"] ?? COLON_LINE.exec(line)?.groups?.["name"];
  return name === undefined ? null : RecipeTextSchema.parse(name.replaceAll(/[*_]/gu, "").trim());
}

export function isSectionLine(line: RecipeText): boolean {
  return sectionName(RecipeTextSchema.parse(line.trim())) !== null;
}

function withoutBlankEdges(lines: RecipeText[]): RecipeText[] {
  const first = lines.findIndex((line) => line !== "");
  if (first === -1) return [];
  const last = lines.findLastIndex((line) => line !== "");
  return lines.slice(first, last + 1);
}

export function recipeSections(text: RecipeText): RecipeSection[] {
  const sections: RecipeSection[] = [{ name: null, lines: [] }];
  for (const line of recipeLines(text)) {
    const trimmed = RecipeTextSchema.parse(line.trim());
    const name = sectionName(trimmed);
    if (name === null) {
      sections.at(-1)?.lines.push(trimmed);
    } else {
      sections.push({ name, lines: [] });
    }
  }
  return sections
    .map((section) => ({ name: section.name, lines: withoutBlankEdges(section.lines) }))
    .filter((section) => section.name !== null || section.lines.length > 0);
}
