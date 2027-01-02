# course-format

The format of a course, shared by the server that stores and checks lessons and the web app that shows them.

- `src/lesson.ts`: parses a lesson's markup into chapters and exercises. Problems carry a line number.
- `src/lesson-text.ts`: the text of a chapter without its markup, for searching.
- `src/prose.ts`: the Markdown subset allowed between and inside exercises.
- `src/topic-map.ts`: works out from the prerequisites what is known, ready and further out, and from goals and
  set aside topics what the map shows.
- `src/course.ts`: schemas of what the server and the web app exchange.

## Lesson markup

Frontmatter (`title`, `requires`), then chapters. Each `## Title` starts a chapter, and the learner sees one at a time.
A component is a tag at the start of a line, with attributes in double quotes, up to its closing tag. Components cannot be
nested. There are no expressions or imports, so a lesson is only data.

| Component                      | Trains      | Body                                                                                                       |
| ------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------- |
| `<Scenario role>`              | Recognition | `###` stages. `### Decide: …` stages hold options. The last stage is `### Debrief`                         |
| `<Choose prompt>`              | Recognition | Options: `- [ ]` or `- [x]`, each followed by an indented `> consequence`                                  |
| `<Classify prompt>`            | Recognition | `###` buckets with `- ` items                                                                              |
| `<FindBug prompt line>`        | Recognition | A code fence, then the explanation. Without `line`, the code has no bug                                    |
| `<Recall prompt>`              | Recall      | The model answer                                                                                           |
| `<Order prompt>`               | Execution   | Numbered steps in the right order. The app shuffles them                                                   |
| `<Predict prompt answer unit>` | Execution   | The reasoning                                                                                              |
| `<Figure caption highlight>`   |             | A table                                                                                                    |
| `<Next>`                       |             | Ideas for later lessons: `- slug: Title \| Question?`. Two spaces of indentation mean one step further out |

Text is paragraphs, `###` headings, lists, tables, quotes and code fences, with `code`, **bold** and _italic_.
