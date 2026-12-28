import { describe, expect, it } from "vitest";

import { parseLesson } from "./lesson.ts";

const NEXT = `<Next>
- queues: Queues | Why do queues form?
  - variation: Variation | Why does busy mean slow?
    - slack: Slack | What is idle time worth?
- casework: Casework | What moves?
</Next>`;

function lesson(body: string, next = NEXT) {
  return parseLesson(`---\ntitle: Test\nrequires: kinds, little\n---\n${body}\n${next}`);
}

function messages(body: string, next = NEXT) {
  return lesson(body, next).problems.map(({ message }) => message);
}

const SCENARIO = `<Scenario role="You run a clinic.">
### 08:00 Situation
A queue forms.

| Hour | Waiting |
| --- | --- |
| 08:00 | 16 |
### Decide: What do you change?
- [ ] Hire
  > It costs money.
- [x] Move nurses
  > The queue
  > shrinks.
### Debrief
Peaks matter.
</Scenario>`;

describe("parseLesson", () => {
  it("splits the lesson into chapters", () => {
    const { chapters, requires, problems } = lesson(`## One\n\nText.\n\n## Two\n${SCENARIO}`);
    expect(problems).toStrictEqual([]);
    expect(requires).toStrictEqual(["kinds", "little"]);
    expect(chapters.map(({ title }) => title)).toStrictEqual(["One", "Two"]);
  });

  it("reads the stages of a scenario", () => {
    const { chapters } = lesson(`## One\n${SCENARIO}`);
    expect(chapters[0]?.blocks[0]).toMatchObject({
      type: "scenario",
      role: "You run a clinic.",
      stages: [
        { title: "08:00 Situation", body: [{ type: "paragraph" }, { type: "table" }] },
        { question: "What do you change?", options: [{}, { consequence: "The queue shrinks." }] },
        { title: "Debrief" },
      ],
    });
  });

  it("links each idea to the one it is nested under", () => {
    const parents = lesson("## One\nText.").ideas.map(({ id, parent }) => [id, parent]);
    expect(parents).toStrictEqual([
      ["queues", null],
      ["variation", "queues"],
      ["slack", "variation"],
      ["casework", null],
    ]);
  });

  it("reports the line of a broken component and keeps the rest", () => {
    const { chapters, problems } = lesson(`## One\n<Quiz prompt="?">\n</Quiz>\nText.`);
    expect(problems).toStrictEqual([
      { line: 6, message: expect.stringContaining("Unknown component <Quiz>") },
    ]);
    expect(chapters[0]?.blocks).toHaveLength(1);
  });

  it.each([
    ["two best options", SCENARIO.replace("[ ]", "[x]"), "exactly one [x] option"],
    ["no debrief", SCENARIO.replace("### Debrief", "### Later"), "must end with a Debrief"],
    ["a nested component", SCENARIO.replace("Peaks matter.", "<Figure>"), "another component"],
    ["an open tag", "<Recall prompt='?'>", "Malformed tag"],
    ["an unclosed tag", '<Recall prompt="?">', "never closed"],
    ["a missing attribute", "<Recall>\nYes.\n</Recall>", "needs prompt"],
    ["a wordy answer", '<Predict prompt="?" answer="ten">\n</Predict>', "plain number"],
    [
      "a bug outside the code",
      '<FindBug prompt="?" line="2">\n```\na\n```\n</FindBug>',
      "outside the code",
    ],
  ])("rejects %s", (_name, body, message) => {
    expect(messages(`## One\n${body}`)).toStrictEqual([expect.stringContaining(message)]);
  });

  it("requires ideas that reach further out", () => {
    expect(messages("## One\nText.", "<Next>\n- a: A | Why?\n</Next>")).toStrictEqual([
      expect.stringContaining("three steps out"),
    ]);
    expect(messages("## One\nText.", "")).toStrictEqual([expect.stringContaining("<Next>")]);
  });
});
