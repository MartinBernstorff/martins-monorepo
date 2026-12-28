# documator

A documentation CLI: it renders a tree of Markdown templates, resolving links, embeds, variables and command output. It replaces [the Python documator](https://github.com/MartinBernstorff/documator), and is the reference example of the [Rust conventions](../../../docs/rust.md).

## Install

```sh
cargo install --locked --path crates/documator
```

## Usage

```
documator [--quiet] render INPUT_DIR OUTPUT_DIR [--watch | --check] [--adopt] [--timeout SECONDS]
documator [--quiet] skills INPUT_DIR OUTPUT_DIR [--watch | --check] [--adopt] [--timeout SECONDS]
```

`render` mirrors the input tree. Links, embeds and commands in a note's frontmatter are rendered like those in its body.

```
Mirror the input tree into the output directory

Usage: documator render [OPTIONS] <INPUT_DIR> <OUTPUT_DIR>

Arguments:
  <INPUT_DIR>
  <OUTPUT_DIR>

Options:
      --watch              Keep running, and render again whenever the input changes
      --check              Write nothing, and fail if the output is out of date [alias: --dry-run]
      --adopt              Take ownership of files documator did not write
      --timeout <SECONDS>  How long each command may run [default: 10.0]
  -h, --help               Print help
```

`--check` renders the whole tree and writes none of it: nothing is created, overwritten or pruned. Every output that is missing, out of date, or still tracked after its template went away is reported, and the run exits non-zero — so CI can fail on a repository whose generated files have drifted from their templates without the job being able to paper over it. Blocks still run, since their output is what the comparison is about; `--check` bounds what documator writes, not what a template's commands do. It cannot be combined with `--watch`.

`skills` compiles the same templates into the flat `<skill-name>/SKILL.md` layout Claude's skill loader expects: nesting in the input tree is organisational only, the filename stem becomes the skill name, and the frontmatter is generated — any keys the template declares pass through, and a declared `description` wins over the name-derived placeholder.

A skill is marked with an `@` on its own name: `@foo.md`, or `@bar/` for a folder holding a `SKILL.md`. Everything unmarked is a _term_ — a note that names something for links to point at and compiles to nothing.

An example tree might look like:

```
my-templates/
├── @foo.md
├── @bar/
│   └── SKILL.md
├── Tracer bullet.md
├── _hidden.md
```

and would result in:

```
.skills/
├── foo/
│   └── SKILL.md
├── bar/
│   └── SKILL.md
```

```
Compile the `@`-marked notes into the `<name>/SKILL.md` layout

Usage: documator skills [OPTIONS] <INPUT_DIR> <OUTPUT_DIR>

Arguments:
  <INPUT_DIR>
  <OUTPUT_DIR>

Options:
      --watch              Keep running, and render again whenever the input changes
      --check              Write nothing, and fail if the output is out of date [alias: --dry-run]
      --adopt              Take ownership of files documator did not write
      --timeout <SECONDS>  How long each command may run [default: 10.0]
  -h, --help               Print help
```

### Notes

`_` means the same thing on a heading as it does on a path segment: this is scratch, and it emits nothing. A `## _Notes` section — or `## _Improvements`, or whatever you want to call it — is somewhere to collect thoughts beside the work they are about, and it is dropped from the output along with every subsection under it. Both commands drop it, from a `SKILL.md`, a mirrored note and a bundled reference alike.

It is dropped before links resolve and before any command block runs, so a `[[dangling link]]` there cannot fail the run and a command there never executes. That is what makes the section a safe place to be sloppy — and the reason not to park a link you are relying on in one, because the rename-everywhere guarantee does not reach into it.

A marked section runs to the next heading at its own level or above, or to a `---` divider — whichever comes first. The divider is how you close scratch that sits in the middle of a section rather than at the end of the note: the rule and the blank air under it are dropped along with the scratch, and the prose below goes on belonging to the heading above. A `---` sitting directly under a line of text is that line's underline, so it names a section instead of closing one, and a `---` inside a fence is code.

Embedding a whole note leaves its marked sections behind, at any depth, so no embed ever drags someone else's scratch into yours. An embed whose `#fragment` names a marked section still gets it, because that is an author asking for it by name. A heading you want rendered that happens to start with `_` should be a code span, `` ## `_private` ``, which does not take the mark.

### Links

A plain `[[wikilink]]` is resolved and replaced; only an embed — the same brackets behind a `!` — still pulls text in. What it becomes depends on what it points at, so the same link reads correctly in both layouts:

| Target                       | Emits                                                                             |
| ---------------------------- | --------------------------------------------------------------------------------- |
| an unmarked note — a term    | its name: `[[Tracer bullet]]` → `Tracer bullet`                                   |
| an `@`-marked note — a skill | an invocation, in a code span: `[[@grill]]` → `` `/grill` ``                      |
| an attachment                | a path to where it landed: `[[diagram.png]]` → `[diagram](../assets/diagram.png)` |

The `@` and `_` prefixes are input-side vocabulary and never reach the reader. `[[Target|display]]` sets the wording for a term or an attachment; a skill ignores it, because `/grill` is a call rather than prose, and the call is emitted in a code span so it reads as one. A `#fragment` rides along on whatever the link emits.

Renaming a note is therefore a rename everywhere it is mentioned, and a link that matches two notes at once, or names a file that is not there (`[[missing.png]]`), is reported and fails the run with exit 1, leaving the source `[[link]]` in place so the author can see what they wrote. A link to a note that does not exist is not an error: it emits its name, as a term would. A call to a skill that does not exist (`[[@missing]]`) is reported, and fails the run with exit 1. A link inside a fence or a code span is quoted rather than resolved, which is how this table is written; so is anything a command prints.

### Output

Every problem is logged where it arises and again at the end of the run, so a long render does not bury its errors above the scrollback. The run closes with a count — `12 files, 1 warning, 2 errors` — followed by the warnings and then the errors, worst news nearest the prompt. Under `--watch` each recompile closes the same way, since a session has no other end to report at.

Log lines are coloured by level when stderr is a terminal, and plain when it is a pipe or when `NO_COLOR` is set. `--quiet` drops the per-file chatter and keeps warnings, errors and the summary; a quiet run that prints nothing is a run that had nothing to report.

### Try it

```sh
mkdir -p 'docs/guides/@plan/references' out compiled
printf '# Review\n\nRun [[@plan]] against a [[Tracer bullet]] first.\n' > 'docs/guides/@review.md'
printf -- '---\ndescription: Plan a change\n---\n# Plan\n' > 'docs/guides/@plan/SKILL.md'
echo '# Spec' > 'docs/guides/@plan/references/spec.md'
echo 'A thin vertical slice.' > 'docs/Tracer bullet.md'
documator render docs out
documator skills docs compiled
```

Two layouts over one tree. `render` mirrors it into `out/`, so `guides/@review.md` stays `guides/review.md`. `skills` flattens it into `compiled/`: the bare `guides/@review.md` becomes `review/SKILL.md` with a name-derived `description`, and the `guides/@plan/` folder becomes `plan/SKILL.md` — carrying its declared `description` through — with `references/spec.md` bundled beside it as `plan/references/spec.md`. `Tracer bullet.md` is a term: `render` mirrors it like any other note, but it compiles to no skill, and it exists so the link in the review has something to name.

`tests/integration/readme.rs` extracts this block verbatim and runs it.

## Recorded runs

`tests/scenarios/*.json` holds 388 runs recorded from the Python CLI: the input tree, the arguments, and the exit code, log and output tree they produced. `tests/integration/golden.rs` replays every file in that folder against the Rust binary and compares all of it. They guard against regressions, so edit one by hand only when its behaviour is meant to change.

The Rust version differs from Python 1.5.2 in these ways:

- `[[@missing]]`, a call to a skill that does not exist, fails the run. Python emitted the call.
- `skills` keeps the permissions and modification time of a bundled file, as `render` does.
- `render` follows directory symlinks, as `skills` does. Both skip a link that leads back to a folder they are already inside.
- `render` resolves links, embeds and commands in the frontmatter of a note, as `skills` does for a bundled note.

- A file that is not UTF-8 is reported as `<path> is not UTF-8`, where Python printed a traceback or a codec error.
- Commands run with an empty stdin, so one that reads it cannot hang the run.
- A manifest holding a path that leaves the output directory (`..` or absolute) counts as unreadable, so pruning can never delete a file outside it.
- Ctrl-C also stops the command that is running. The run exits 130, or 0 under `--watch`.
- A timeout or Ctrl-C ends the run even if the command left a daemon behind that still holds its output open.
- A read-only attachment can be rendered again. Python failed on the second run, unable to overwrite its own copy.
- A dangling symlink in the output directory counts as a file documator did not write, so nothing is written through it.
- An unreadable or unwritable file ends the run with a message and exit 2, where Python printed a traceback and exited 1.
- `--timeout` rejects `inf`, `nan`, `1_0` and values too large to represent.
- An empty `INPUT_DIR` or `OUTPUT_DIR` is a usage error, where Python read it as the current directory.
- Lines end at `\n` only. Python also split on characters such as form feed and U+2028.
- Help and usage errors are worded by clap rather than Typer. The exit codes are the same.
