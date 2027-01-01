# Agent instructions

Martin's monorepo: web apps, shared packages and tools, in any language. moon runs the tasks; pnpm manages the TypeScript projects, cargo the Rust crates.

Sections marked with a scope (such as "TypeScript projects") apply only to those projects. Everything else applies to the whole repo.

## Layout

- `apps/<app>`: deployable apps. All are web apps (React + Vite) so far. An app that needs a backend keeps it in `apps/<app>/server`.
- `packages/<pkg>`: shared packages (e.g. `packages/ui-lib`) and tools (e.g. `packages/repo-checks`). TypeScript packages are source-only: apps import their source directly via the package's `exports`; there is no build step.
- `crates/<crate>`: Rust crates, one Cargo workspace. See [Rust conventions](#rust-conventions-crates).
- `docs/`: repo-wide docs. Each project also has its own `docs/` folder.

## Tasks

- Always run tasks through moon, never the underlying tool directly. This runs dependencies and caches aggressively. E.g. `moon run web:build`, not `vite build`.
- Never run tests locally, not even a single file; they run only in CI. This rules out `:test`, and `:full` and `moon ci`, which include it. Write and update tests as usual, check them with `<project>:typecheck` and `:phase-1`, and let CI run them on the pull request.
- `moon run :phase-1`: fast checks, auto-fixes lint and formatting. Run before committing.
- `moon run :full`: everything (typecheck, lint, format, test, build), check-only. For CI.
- `moon ci`: what CI runs (all tasks affected by the change, except those marked `runInCI: false`).
- `moon run web:dev`: start the web app dev server.

## CI

- `.github/workflows/ci.yml` runs `moon ci`. Pin every action to a full commit SHA with the version in a trailing comment (`uses: owner/action@<sha> # vX.Y.Z`); renovate keeps them updated.
- Workflows are linted by `moon run root:actionlint`. actionlint and other CLI tools are pinned in `.prototools` (proto plugins live in `.proto/plugins/`).
- Renovate (`renovate.json`) runs weekdays at 09:00 Europe/Copenhagen and auto-merges once CI is green.
- GitHub repo settings (squash-only, required `checks`, delete branch on merge, auto-merge) are applied by `scripts/configure-github-repo.sh`.

## Adding a project

For a Rust crate, follow `docs/rust.md` instead.

1. Create `apps/<name>` or `packages/<name>` with a `moon.yml` and a `docs/` folder. Give it `phase-1` and `full` tasks, so the repo-wide commands and `moon ci` cover it.
2. moon discovers it automatically (`.moon/workspace.yml` globs `apps/*` and `packages/*`); its project id is the directory name.

For a TypeScript project, also:

1. Add a `package.json` and a `tsconfig.json` extending `../../tsconfig.base.json`.
2. If an app consumes a package, add it as a `workspace:*` dependency, list it under `dependsOn` in the app's `moon.yml`, and add the package's `src/**/*` to the app's `sources` file group.
3. Run `moon run repo-checks:boundaries-write` to regenerate `rev-dep.config.json`, and review the diff. Do the same whenever a project's workspace dependencies change.
4. For a new React app, copy `apps/web`'s `steiger.config.ts` and `fsd` task.

## Module boundaries (TypeScript projects)

Enforced by `moon run root:boundaries`, part of `full`/`moon ci`. It first runs `repo-checks:boundaries-config`, then rev-dep.

- Each project imports only its own files and the `exports` entry files of the workspace packages declared in its `package.json`. Deep imports into another project's internals fail.
- Apps are never dependencies. Share code by moving it into a package.
- Every JavaScript or TypeScript file (`.ts`, `.tsx`, `.js`, …) must live inside a project with a `package.json` in `apps/` or `packages/`. One anywhere else fails the check. Projects without such files need no `package.json`.
- No circular imports, unresolved imports, or imports of packages missing from the project's `package.json`.
- `rev-dep.config.json` is generated, never hand-edited: it must exactly match the config derived from the workspace (one rev-dep workspace per TypeScript project). Adding a TypeScript project without regenerating it, or loosening a rule by hand, fails the check.

## TypeScript conventions (TypeScript projects)

- No comments in code (`repo/no-comments`, from `packages/lint-rules`). Say it with names, types and tests; put explanations in the project's `docs/`. Allowed: tool directives (`oxlint-disable…`, `eslint-disable…`, `@ts-expect-error`, triple-slash references) and comments a human approved by including `Approved by: @<github-username>`. Never add an approval yourself; ask the human. `moon run :phase-1` removes other comments.
- No `as` casts, except `as const`. Prefer inference, fixing the source type, or narrowing with a type guard. Enforced by oxlint.
- Infer types instead of re-declaring them (e.g. `z.infer<typeof Schema>`, inferred return types).
- Use zod for validation and parsing. Never use bare primitives for domain values: use branded zod types for function params, return types and schema fields.

  ```ts
  function getUser(id: string) {} // Bad

  const UserIdSchema = z.uuid().brand<"UserId">();
  type UserId = z.infer<typeof UserIdSchema>;
  function getUser(id: UserId) {} // Good
  ```

## Rust conventions (crates)

Read `docs/rust.md` before writing Rust. Enforced by `<crate>:lint` and `root:rust-policy`.

- No primitives in declarations (parameters, returns, fields, variants, constants, bounds): use a newtype with one private field. Primitives enter through `From`/`TryFrom`/`FromStr` and leave through `AsRef`/`Display`. Function bodies may use them, and a predicate may return `bool`.
- No comments, doc comments included, and no `#[allow]`/`#[expect]`. The exception is the same as for TypeScript: a human's `Approved by: @<github-username>`. Never add an approval yourself; ask the human.
- Every rustc and clippy lint is denied, `restriction` included: no `unwrap`, no `as`, no panics, no unchecked arithmetic outside tests. Fix the code; do not loosen `Cargo.toml`, `clippy.toml` or `deny.toml` without asking.

## React conventions (React apps and `packages/ui-lib`)

- React Compiler is enabled (via `@rolldown/plugin-babel` in each app's `vite.config.ts`). Never use `memo`, `useMemo` or `useCallback`; the compiler memoizes. Enforced by oxlint.
- Use TanStack DB (`@tanstack/react-db`) for data fetching, caching and optimistic updates.

## Feature-Sliced Design (React apps)

Each React app's `src/` follows [Feature-Sliced Design](https://feature-sliced.design), enforced by Steiger (`moon run <app>:fsd`, part of `full`/`moon ci`).

Place code in `pages/` first. Duplication across pages is acceptable and does not automatically require extraction to a lower layer. Extract only when the same code is currently used in multiple places (not hypothetically), the usages do not always change together, and the boundary has a focused responsibility.

Not all layers are required. Most apps can start with only `shared/`, `pages/` and `app/`. Add `widgets/`, `features/`, `entities/` only when they provide clear value. Do not create empty layer folders "just in case".

Layers, highest to lowest:

```
app/       → App initialization, providers, routing, entrypoint
pages/     → Route-level composition, owns its own logic
widgets/   → Large composite UI blocks reused across multiple pages
features/  → Reusable user interactions (only when used in 2+ places)
entities/  → Reusable business domain models (only when used in 2+ places)
shared/    → Infrastructure with no business logic (UI kit, utils, API client)
```

Import rule: a module may only import from layers strictly below it. Cross-imports between slices on the same layer are forbidden. Import a slice through its public API (`index.ts`), never its internals.

```ts
// Allowed
import { Button } from "../../shared/ui/button.tsx"; // features → shared
import { useUser } from "../../entities/user/index.ts"; // pages → entities

// Violation
import { loginUser } from "../../features/auth/index.ts"; // entities → features
import { likePost } from "../like-post/index.ts"; // features → features
```

Segments group code within a slice by technical purpose:

- `ui/`: UI components, styles, display-related code
- `model/`: data models, state stores, business logic, validation
- `api/`: backend integration, request functions, API-specific types
- `lib/`: internal utility functions for this slice
- `config/`: configuration, feature flags

## Conventions

- Use conventional commits.

## UI conventions (React apps and `packages/ui-lib`)

UI components come from `@martins-monorepo/ui-lib` (shadcn Base UI + kibo-ui, styled with Tailwind). See `packages/ui-lib/docs/README.md` for adding components and wiring an app's styles.

- Every action has a hotkey, including buttons. Use `HotkeyButton` for it; register other shortcuts with `useHotkey` from `@tanstack/react-hotkeys`, never a hand-rolled `keydown` listener.
  - The hotkey _presses_ the button (click on keydown, pressed state until keyup) rather than calling the action directly, so the user sees what happened. `HotkeyButton` does this.
  - When the action has a clear affordance, show the shortcut with the shadcn `Kbd` component. Never show it on mobile (`useIsMobile`). `HotkeyButton` does both.
- Destructive actions (delete, discard, anything irreversible) are shown in red and require confirmation. Use `DestructiveActionButton`.
- Hover states are CSS only (Tailwind `hover:`), never JavaScript (`onMouseEnter`/`onMouseLeave` + state): JS hover lags. oxlint rejects mouse-hover props on DOM elements.
- Avoid UI reflow whenever reasonable: reserve space for content that loads or appears late.
