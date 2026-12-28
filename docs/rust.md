# Rust conventions

Strict on purpose: whatever the compiler or a checker can rule out is ruled out, so review is left with design. `crates/documator` is the reference example.

`moon run :phase-1` runs the fast checks, `moon run :full` and CI run all of them.

| Rule                                                          | Enforced by                            |
| ------------------------------------------------------------- | -------------------------------------- |
| [No primitives in declarations](#no-primitives)               | `root:rust-policy`                     |
| [No comments](#no-comments)                                   | `root:rust-policy`                     |
| [No lint suppressions](#no-suppressions)                      | `root:rust-policy`                     |
| [No macros that declare items](#no-hidden-items)              | `root:rust-policy`                     |
| Every crate inherits the lint policy; nothing overrides it    | `root:rust-policy`                     |
| Rust lives in `crates/<name>/` only                           | `root:rust-policy`                     |
| No `unsafe`                                                   | rustc, `forbid` (cannot be overridden) |
| [No panics, unchecked arithmetic, or ignored results](#lints) | `<crate>:lint` (clippy)                |
| Formatting                                                    | `root:rust-format`                     |
| Licenses, advisories, registries and duplicate versions       | `root:rust-deny` (`deny.toml`)         |
| No unused dependencies                                        | `root:rust-unused-dependencies`        |
| One compiler version for everyone                             | `rust-toolchain.toml`                  |

## No primitives

A `String` or `u32` in a signature says nothing about what it holds, and lets two values be swapped by mistake. Declarations use newtypes:

```rust
fn rename(from: &str, to: &str) {} // Bad

struct OldName(String);
struct NewName(String);
fn rename(from: &OldName, to: &NewName) {} // Good
```

This covers function parameters and return types, struct fields, enum variants, type aliases, constants, trait definitions and generic bounds (`impl Into<String>`). Primitives are numbers, `bool`, `char`, strings, paths, collections, slices, arrays, tuples, `Duration`, `Instant`, `SystemTime`, `NonZero*`, atomics (`AtomicBool`), C types (`c_int`) and raw pointers.

A newtype is a tuple struct with one **private** field. The privacy is the point: the only way in is a constructor, so an invalid value cannot exist. A collection newtype holds other newtypes (`struct Users(Vec<User>)`), except that `u8` is allowed for raw bytes.

Allowed:

- Trait implementations, whose signatures the trait dictates. So primitives enter through `From` (every value is valid), `TryFrom` or `FromStr` (some are not), and leave through `AsRef`, `Into` or `Display`. `derive_more` derives most of these.
- Returning a bare `bool`, from a function or closure. Name it as a predicate: `is_ready`.
- Anything inside a function body.
- Const generics.

Validate once, at the edge, and carry the proof in the type:

```rust
#[derive(Clone, Copy, Debug)]
pub(crate) struct Port(u16);

impl TryFrom<u16> for Port {
    type Error = PortError;

    fn try_from(raw: u16) -> Result<Self, Self::Error> {
        if raw < 1024 {
            return Err(PortError::Privileged);
        }
        Ok(Self(raw))
    }
}
```

## No comments

Say it with names, types and tests; put explanations in the crate's `docs/`. Doc comments and `#[doc = "…"]` count as comments. `Cargo.toml` and other configuration may have comments.

A comment stays if a human approved it, in the comment itself: `Approved by: @<github-username>`. Agents never add an approval; they ask.

## No suppressions

`#[allow]`, `#[expect]` and `#[warn]`, also inside `cfg_attr`, need a reason approved by a human in the same way:

```rust
#[expect(clippy::as_conversions, reason = "FFI needs it. Approved by: @<github-username>")]
```

`#[clippy::…]` (which can raise a limit such as `cognitive_complexity`) and `#[rustfmt::…]` are rejected too, and cannot be approved.

Change the code first. If a lint is wrong everywhere, change the policy in the root `Cargo.toml`, with the reason next to it.

## No hidden items

`macro_rules!`, macros that expand to items (`thread_local! { … }`) and macros in type position are rejected, because the checker cannot see the declarations they produce. Macros in function bodies (`format!`) are fine, and so are derives. `#[path]` and `include!` are rejected too: they load files the checker does not read.

## Lints

The root `Cargo.toml` denies every rustc and clippy group, including `clippy::restriction`. Each opt-out there says why; most contradict another lint. In practice:

- No `unwrap`, `expect`, `panic!`, `todo!` or `[index]` outside tests. Return an error type (`thiserror`) or use `get`.
- No `as` casts and no arithmetic that can overflow. Use `try_from`, `checked_*` or `saturating_*`. Release builds keep overflow checks on.
- No ignored results or wildcard `_` match arms over enums, so adding a variant breaks every place that must handle it.
- Functions have at most 60 lines, 5 parameters and a cognitive complexity of 12 (`clippy.toml`).

## Tests

- Unit tests live in a `#[cfg(test)]` module.
- Integration tests are one target: `tests/integration/main.rs`, whose modules are each marked `#[cfg(test)]`. Without the marker clippy treats them as production code and rejects `unwrap`.
- Tests follow the same rules on primitives and comments.

## Exception

`packages/agent-time` predates these rules. Until it moves to `crates/`, `rust-policy` skips it, it stays out of the Cargo workspace, and it runs its own lint, format and test tasks with its own `clippy.toml`. Do not add others.

## Adding a crate

1. Create `crates/<name>` with `Cargo.toml` (copy `crates/documator`'s, keep `[lints] workspace = true`), `src/` and `docs/README.md`.
2. Add a `moon.yml` with its `language`, `layer` and `tags`. Any project with a `Cargo.toml` inherits `lint`, `test`, `phase-1` and `full` from `.moon/tasks/rust.yml`.
3. Run `cargo check` once to update `Cargo.lock`, then `moon run :full`.

A dependency with a new license, or a second version of a crate, fails `root:rust-deny`. Extend `deny.toml` with a `reason`.

## Setup

Install [rustup](https://rustup.rs). The first `cargo` command installs the pinned toolchain. `cargo-deny` and `cargo-machete` are proto tools pinned in `.prototools`; proto asks you to trust the config again whenever that file changes (`proto trust`).

Because whole lint groups are denied, a toolchain upgrade can turn on new lints. Renovate's pull request then fails until the code is adapted.

## What is not enforced

- That a newtype is named well, or validates what it should.
- That a scalar newtype's `From` ought to be a `TryFrom`.
- That an approval was really written by the person it names. Check this in review.
