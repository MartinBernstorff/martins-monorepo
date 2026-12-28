use derive_more::{AsRef, Display, From};

use crate::shell::{CommandText, Word, Words};
use crate::vocabulary::Term;

#[derive(AsRef, Clone, Debug, Display, From, PartialEq, Eq)]
#[as_ref(str)]
#[from(String, &str)]
pub(crate) struct CommandName(String);

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct CommandNames(Vec<CommandName>);

#[derive(AsRef, Clone, Debug, Default, Display, From, PartialEq, Eq)]
#[as_ref(str)]
#[from(String, &str)]
pub(crate) struct JoinedNames(String);

impl CommandNames {
    pub(crate) fn append(&mut self, others: &Self) {
        self.0.extend_from_slice(&others.0);
    }

    pub(crate) fn joined(&self) -> JoinedNames {
        JoinedNames(
            self.0
                .iter()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join(" | "),
        )
    }
}

impl From<CommandName> for CommandNames {
    fn from(name: CommandName) -> Self {
        Self(vec![name])
    }
}

impl From<&CommandText> for CommandNames {
    fn from(text: &CommandText) -> Self {
        let Ok(commands) = text.commands() else {
            return Self::from(CommandName::from("<unparsed>"));
        };
        let mut names: Vec<_> = commands
            .into_iter()
            .filter_map(|words| name_of(&words))
            .collect();
        names.dedup();
        Self(names)
    }
}

impl JoinedNames {
    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub(crate) fn names(&self) -> impl Iterator<Item = Term<'_>> {
        self.0
            .split(" | ")
            .filter(|name| !name.is_empty())
            .map(Term::from)
    }

    pub(crate) fn shortened(&self) -> Self {
        Self(self.0.chars().take(500).collect())
    }
}

#[derive(Clone, Copy)]
struct Arguments<'words>(&'words [Word]);

#[derive(Clone, Copy)]
struct Call<'words> {
    first: Term<'words>,
    arguments: Arguments<'words>,
}

impl<'words> Arguments<'words> {
    fn call(self) -> Option<Call<'words>> {
        self.0.split_first().map(|(first, arguments)| Call {
            first: Term::from(first.as_ref()),
            arguments: Self(arguments),
        })
    }

    fn first(self) -> Option<Term<'words>> {
        self.call().map(|call| call.first)
    }

    const fn is_empty(self) -> bool {
        self.0.is_empty()
    }

    fn after_first(self) -> Option<Self> {
        self.call().map(|call| call.arguments)
    }

    fn after_separator(self) -> Option<Self> {
        let mut rest = self;
        while let Some(call) = rest.call() {
            rest = call.arguments;
            if call.first.as_ref() == "--" {
                return Some(rest);
            }
        }
        None
    }

    fn without_flags(self) -> Option<Self> {
        let mut rest = self;
        while let Some(call) = rest.call() {
            if !call.first.is_flag() {
                break;
            }
            rest = if call.first.is_flag_with_value() {
                call.arguments.after_first().unwrap_or(Self(&[]))
            } else if call.first.is_flag_without_value() {
                call.arguments
            } else {
                return None;
            };
        }
        Some(rest)
    }

    fn without_wrappers(self) -> Self {
        let mut words = self;
        while let Some(call) = words.call() {
            match call.wrapped() {
                Some(inner) if !inner.is_empty() => words = inner,
                Some(_) if call.first.is_assignment() || call.program().precedes_a_command() => {
                    return Self(&[]);
                }
                Some(_) | None => break,
            }
        }
        words
    }
}

impl<'words> Call<'words> {
    fn program(self) -> Term<'words> {
        <&str>::from(self.first)
            .rsplit_once('/')
            .map_or(self.first, |(_, program)| Term::from(program))
    }

    fn wrapped(self) -> Option<Arguments<'words>> {
        if self.first.is_assignment() {
            return Some(self.arguments);
        }
        let program = self.program();
        let next = self.arguments.first();
        match (program.as_ref(), next.map(<&str>::from)) {
            ("command", Some("-v" | "-V")) => None,
            ("time", Some("-p")) => self.arguments.after_first(),
            _ if program.precedes_a_command() => self.arguments.without_flags(),
            ("mise", Some("exec" | "x")) | ("fnox", Some("exec" | "run")) => {
                self.arguments.after_separator()
            }
            ("uv", Some("run")) => {
                let inner = self.arguments.after_first()?.without_flags()?;
                let is_separated = inner.first().is_some_and(|first| first.as_ref() == "--");
                if is_separated {
                    inner.after_first()
                } else {
                    Some(inner)
                }
            }
            ("timeout" | "gtimeout", _) => self.arguments.without_flags()?.after_first(),
            _ => None,
        }
    }

    fn with_subcommands(self) -> CommandName {
        let program = self.program();
        let mut name = program.to_string();
        let mut depth = if program.has_two_subcommands() {
            2_u8
        } else {
            1
        };
        let mut rest = self.arguments;
        while depth > 0
            && let Some(call) = rest.without_flags().and_then(Arguments::call)
            && call.first.is_safe()
        {
            if !name.contains(' ') && call.first.runs_the_next_word() {
                depth = 2;
            }
            name.push(' ');
            name.push_str(call.first.as_ref());
            if Term::from(name.as_str()).is_followed_by_arguments() {
                break;
            }
            depth = depth.saturating_sub(1);
            rest = call.arguments;
        }
        CommandName(name)
    }
}

fn name_of(words: &Words) -> Option<CommandName> {
    let call = Arguments(words.as_ref()).without_wrappers().call()?;
    let program = call.program();
    let next = call.arguments.first();
    let is_lookup = program.as_ref() == "command" && next == Some(Term::from("-v"));
    if program.is_ignored() || is_lookup {
        return None;
    }
    if !program.is_safe() {
        return Some(CommandName::from("<other>"));
    }
    if program.as_ref().starts_with("python")
        && next == Some(Term::from("-m"))
        && let Some(module) = call.arguments.after_first().and_then(Arguments::first)
        && module.is_safe()
    {
        return Some(CommandName(format!("{program} -m {module}")));
    }
    Some(if program.has_subcommand() {
        call.with_subcommands()
    } else {
        CommandName::from(program.as_ref())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[track_caller]
    fn check(command: &CommandText, expected: &JoinedNames) {
        assert_eq!(CommandNames::from(command).joined(), *expected, "{command}");
    }

    #[test]
    fn keeps_program_and_subcommand_in_order() {
        check(
            &"moon run backend:types".into(),
            &"moon run backend:types".into(),
        );
        check(
            &"cd app && git -C /x status --short | head -5; gh pr view 61".into(),
            &"git status | head | gh pr view".into(),
        );
        check(
            &"/usr/bin/grep -r foo . || ./scripts/build.sh a b".into(),
            &"grep | build.sh".into(),
        );
        check(
            &"python3 -m pytest tests".into(),
            &"python3 -m pytest".into(),
        );
        check(
            &"npm run build & wait".into(),
            &"npm run build | wait".into(),
        );
    }

    #[test]
    fn removes_wrappers() {
        check(
            &"mise exec -- fnox exec --only KEY -- uv run --frozen pytest -x".into(),
            &"pytest".into(),
        );
        check(&"timeout 60 moon run a:b".into(), &"moon run a:b".into());
        check(
            &"timeout -k 5 1m uv run --with x ruff check .".into(),
            &"ruff check".into(),
        );
        check(
            &"FOO=bar sudo -n env A=1 cargo test".into(),
            &"cargo test".into(),
        );
        check(
            &"/usr/bin/time -p mise x node@26 -- node x.js; time (ls)".into(),
            &"node | ls".into(),
        );
        check(
            &"mise run backend-test".into(),
            &"mise run backend-test".into(),
        );
        check(
            &"moon run 'backend:#pre-push'".into(),
            &"moon run backend:#pre-push".into(),
        );
    }

    #[test]
    fn ignores_heredocs_and_redirects() {
        check(
            &"python3 - <<'EOF' 2>&1 | tail -3\nimport secret\nrm -rf\nEOF\nls".into(),
            &"python3 | tail | ls".into(),
        );
        check(
            &"cat <<-END > out.txt\n\tgit push\n\tEND\ngit add .".into(),
            &"cat | git add".into(),
        );
        check(
            &"moon run a:b >/tmp/log 2>&1 &>> x < in".into(),
            &"moon run a:b".into(),
        );
        check(
            &"git commit -m \"$(cat <<'EOF'\nfix: it's (done)\nEOF\n)\"".into(),
            &"cat | git commit".into(),
        );
        check(&"cat <<EOF\nnever closed\npassword".into(), &"cat".into());
        check(&"wc -l <<< secret".into(), &"wc".into());
    }

    #[test]
    fn reads_shell_syntax() {
        check(&"for f in a b; do rg x $f; done".into(), &"rg".into());
        check(
            &"if [[ a && b ]]; then ls; else rm x; fi".into(),
            &"ls | rm".into(),
        );
        check(
            &CommandText::from(
                [
                    "X=$(git rev-parse HEAD) && echo \"$(date) $((1+2)) $",
                    "{X",
                    ":-y}\"",
                ]
                .concat(),
            ),
            &"git rev-parse | date".into(),
        );
        check(&"(cd x && pnpm install)".into(), &"pnpm install".into());
        check(
            &"case $x in a|b) ls;; *) pwd;; esac; wc".into(),
            &"ls | pwd | wc".into(),
        );
        check(
            &"f() { ls; }; diff <(sort a) <(uniq b)".into(),
            &"ls | sort | uniq | diff".into(),
        );
        check(&"# git push\nls \\\n  -la # rm".into(), &"ls".into());
        check(
            &"arr=(git push); until curl x; do sleep 5; done".into(),
            &"curl | sleep".into(),
        );
    }

    #[test]
    fn never_reports_arguments() {
        check(
            &"curl -H 'Authorization: Bearer abc' https://x.y".into(),
            &"curl".into(),
        );
        check(&"gh -R me/private pr list".into(), &"gh pr list".into());
        check(&"git \"$TOKEN\"".into(), &"git".into());
        check(
            &"docker run --name db postgres; docker compose up".into(),
            &"docker run | docker compose up".into(),
        );
        check(
            &"gh api -X POST repos/a/b; gh --unknown value pr".into(),
            &"gh api | gh".into(),
        );
        check(
            &"uv run --unknown value pytest; sudo --unknown value ls".into(),
            &"uv run | sudo".into(),
        );
        check(&"$CMD x; 'a b' c".into(), &"<other>".into());
        check(&"aB3dE6gH9jK2mN5pQ8sT1vW4".into(), &"<other>".into());
        check(&"echo 'unbalanced".into(), &"<unparsed>".into());
        check(&"cd x".into(), &"".into());
    }
}
