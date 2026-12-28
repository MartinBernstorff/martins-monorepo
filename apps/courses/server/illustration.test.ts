import { describe, expect, it } from "vitest";

import { illustrationProblems } from "./illustration.ts";

const svg = (content: string, viewBox = "0 0 640 400") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${content}</svg>`;

describe("an illustration", () => {
  it("may use gradients, filters and blend modes", () => {
    const content = `<title>Boats</title><defs><filter id="f"><feTurbulence/></filter><g id="b"/></defs>
      <g filter="url(#f)" style="mix-blend-mode:multiply"><use href="#b"/></g>`;
    expect(illustrationProblems(svg(content))).toStrictEqual([]);
  });

  it.each([
    ["scripts", svg("<script>alert(1)</script>"), "<script> is not allowed"],
    ["HTML", svg("<foreignObject/>"), "<foreignObject> is not allowed"],
    ["images", svg('<image href="#a"/>'), "<image> is not allowed"],
    ["images in filters", svg('<feImage href="#a"/>'), "<feImage> is not allowed"],
    ["event handlers", svg('<g onclick="x()"/>'), "onclick is not allowed"],
    ["other styles", svg('<g style="fill:red"/>'), "style may only set mix-blend-mode"],
    ["links to other sites", svg('<use href="https://a.example/x#b"/>'), "does not refer to"],
    ["remote fills", svg('<g fill="url(https://a.example)"/>'), "does not refer to"],
    ["missing references", svg('<g fill="url(#gone)"/>'), '"#gone" does not refer to'],
    ["duplicate ids", svg('<g id="a"/><g id="a"/>'), 'The id "a" is used twice'],
    ["another size", svg("", "0 0 10 10"), "The viewBox must be"],
    ["a doctype", `<!DOCTYPE svg>${svg("")}`, "A doctype is not allowed"],
    ["other files", "<html/>", "The file must be an <svg"],
    ["broken XML", svg("<g>"), "unexpected close tag"],
    ["nothing", "", "document must contain a root element"],
  ])("rejects %s", (_, source, problem) => {
    expect(illustrationProblems(source).join("\n")).toContain(problem);
  });
});
