import { Resvg } from "@resvg/resvg-js";
import { SaxesParser } from "saxes";
import { z } from "zod";

const MAX_LENGTH = 150_000;
const RENDERED_WIDTH = 960;
const VIEW_BOX = "0 0 640 400";
const NAMESPACE = "http://www.w3.org/2000/svg";
const ELEMENTS = new Set([
  "svg",
  "title",
  "defs",
  "g",
  "use",
  "symbol",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "clipPath",
  "mask",
  "pattern",
  "linearGradient",
  "radialGradient",
  "stop",
  "filter",
]);
const FILTER_PRIMITIVE = /^fe(?!Image$)[A-Z]\w*$/u;
const EVENT_HANDLER = /^on/iu;
const REFERENCE = /url\(\s*(?<target>[^)]*)\)/giu;
const LOCAL_REFERENCE = /^["']?#(?<id>[^"']+)["']?$/u;
const STYLE = /^\s*mix-blend-mode\s*:\s*[a-z-]+\s*;?\s*$/u;

const attributeProblems = (name: string, value: string) => {
  if (EVENT_HANDLER.test(name)) {
    return [`${name} is not allowed`];
  }
  if (name === "style" && !STYLE.test(value)) {
    return ["style may only set mix-blend-mode"];
  }
  return [];
};

const referencesIn = (name: string, value: string) =>
  name === "href" || name === "xlink:href"
    ? [value]
    : [...value.matchAll(REFERENCE)].map(({ groups }) => groups?.["target"] ?? "");

export const illustrationProblems = (source: string): readonly string[] => {
  if (source.length > MAX_LENGTH) {
    return [`The file is longer than ${MAX_LENGTH} characters`];
  }
  const problems: string[] = [];
  const ids = new Set<string>();
  const references: string[] = [];
  let depth = 0;
  const parser = new SaxesParser();
  parser.on("error", ({ message }) => {
    problems.push(message);
  });
  parser.on("doctype", () => {
    problems.push("A doctype is not allowed");
  });
  parser.on("opentag", ({ name, attributes }) => {
    if (!ELEMENTS.has(name) && !FILTER_PRIMITIVE.test(name)) {
      problems.push(`<${name}> is not allowed`);
    }
    if (depth === 0) {
      if (name !== "svg" || attributes["xmlns"] !== NAMESPACE) {
        problems.push(`The file must be an <svg xmlns="${NAMESPACE}">`);
      }
      if (attributes["viewBox"] !== VIEW_BOX) {
        problems.push(`The viewBox must be "${VIEW_BOX}"`);
      }
    }
    depth += 1;
    for (const [attribute, value] of Object.entries(attributes)) {
      problems.push(...attributeProblems(attribute, value));
      references.push(...referencesIn(attribute, value));
      if (attribute === "id") {
        if (ids.has(value)) {
          problems.push(`The id "${value}" is used twice`);
        }
        ids.add(value);
      }
    }
  });
  parser.on("closetag", () => {
    depth -= 1;
  });
  parser.write(source).close();
  for (const reference of references) {
    const id = LOCAL_REFERENCE.exec(reference.trim())?.groups?.["id"];
    if (id === undefined || !ids.has(id)) {
      problems.push(`"${reference}" does not refer to an id in the file`);
    }
  }
  return [...new Set(problems)];
};

export const IllustrationSchema = z
  .string()
  .superRefine((source, context) => {
    for (const message of illustrationProblems(source)) {
      context.addIssue({ code: "custom", message });
    }
  })
  .brand<"Illustration">();
export type Illustration = z.infer<typeof IllustrationSchema>;

export const StyleGuideSchema = z.string().trim().min(1).max(4000).brand<"StyleGuide">();
export type StyleGuide = z.infer<typeof StyleGuideSchema>;

export const PngSchema = z.base64().brand<"Png">();
export type Png = z.infer<typeof PngSchema>;

const SVG = /<svg[\s>][\s\S]*<\/svg>/u;
const GUIDE = /<guide>(?<guide>[\s\S]*?)<\/guide>/u;

export const svgIn = (answer: string) => SVG.exec(answer)?.[0];
export const guideIn = (answer: string) => GUIDE.exec(answer)?.groups?.["guide"];

export const renderIllustration = (illustration: Illustration): Png =>
  PngSchema.parse(
    new Resvg(illustration, {
      fitTo: { mode: "width", value: RENDERED_WIDTH },
      font: { loadSystemFonts: false },
    })
      .render()
      .asPng()
      .toString("base64"),
  );
