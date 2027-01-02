import { expect, it } from "vitest";

import { chapterText } from "./lesson-text.ts";
import { parseLesson } from "./lesson.ts";

const textOf = (body: string) =>
  parseLesson(`---\ntitle: Test\n---\n## One\n${body}`).chapters.flatMap((chapter) =>
    chapterText(chapter),
  );

it.each([
  ["prose", "A **busy** `queue`.\n- One\n  - Two", ["A busy queue.", "One", "Two"]],
  ["tables", "| Hour | Load |\n| --- | --- |\n| 07 | **4** |", ["Hour · Load", "07 · 4"]],
  ["code", "```\na * b * c\n```", ["a * b * c"]],
  [
    "figures",
    '<Figure caption="Who waits">\n| Room |\n| --- |\n| Hall |\n</Figure>',
    ["Who waits", "Room", "Hall"],
  ],
  [
    "scenarios",
    '<Scenario role="A nurse">\n### Decide: Now?\n- [x] Yes\n  > Good\n- [ ] No\n  > Bad\n### Debrief\nDone.\n</Scenario>',
    ["A nurse", "Now?", "Yes", "Good", "No", "Bad", "Debrief", "Done."],
  ],
  [
    "choices",
    '<Choose prompt="Which?">\n- [x] Left\n  > Fine\n- [ ] Right\n  > Full\n</Choose>',
    ["Which?", "Left", "Fine", "Right", "Full"],
  ],
  [
    "classifications",
    '<Classify prompt="Sort">\n### Hot\n- Fire\n### Cold\n- Ice\n</Classify>',
    ["Sort", "Hot", "Cold", "Fire", "Ice"],
  ],
  [
    "bugs",
    '<FindBug prompt="Where?" line="1">\n```\nx = 1\n```\nThere.\n</FindBug>',
    ["Where?", "x = 1", "There."],
  ],
  ["recall", '<Recall prompt="Why?">\nBecause.\n</Recall>', ["Why?", "Because."]],
  ["orders", '<Order prompt="Steps">\n1. Boil\n2. Pour\n</Order>', ["Steps", "Boil", "Pour"]],
  [
    "predictions",
    '<Predict prompt="How many?" answer="25" unit="people">\nA peak.\n</Predict>',
    ["How many?", "25 people", "A peak."],
  ],
])("reads the text of %s without its markup", (_name, body, expected) => {
  expect(textOf(body)).toStrictEqual(expected);
});
