# rust-policy

Checks the [Rust conventions](../../../docs/rust.md) that clippy cannot. Run it with `moon run root:rust-policy`.

It reads every file git tracks or would track, except those in `packages/agent-time` ([why](../../../docs/rust.md#exception)), prints each violation as `file:line:column: [rule] message`, and exits 1 if there are any.

| Rule              | Rejects                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `no-primitives`   | A primitive in a declaration, or a newtype whose field is not private                      |
| `no-comments`     | A comment or doc attribute without an approval                                             |
| `no-suppressions` | `allow`, `expect` or `warn` without an approved reason; `#[clippy::…]` and `#[rustfmt::…]` |
| `no-hidden-items` | A macro that declares items or types; `#[path]` on a module                                |
| `inherit-lints`   | A crate without `[lints] workspace = true`; nested clippy or cargo config                  |
| `crates-only`     | A `.rs` file outside `crates/<name>/`                                                      |
| `parse`           | A file that is not valid Rust                                                              |

An approval is `Approved by: @<github-username>`.

Comments are found with rustc's own lexer, so text in string literals is never mistaken for one. Attributes are found in the raw tokens, so one inside a macro's arguments is seen too. Everything else is read from the syntax tree (`syn`), without expanding macros or resolving names: a primitive hidden behind an imported alias is not seen here, but declaring that alias is itself a violation.
