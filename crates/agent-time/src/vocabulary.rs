use derive_more::{AsRef, Display, From, Into};

#[derive(AsRef, Clone, Copy, Debug, Display, From, Into, PartialEq, Eq)]
#[as_ref(str)]
pub(crate) struct Term<'text>(&'text str);

#[derive(Clone, Copy, Debug)]
pub(crate) struct Vocabulary(&'static str);

impl Vocabulary {
    fn contains(self, wanted: Term<'_>) -> bool {
        self.0.split(", ").any(|listed| listed == wanted.0)
    }
}

const PREFIXES: Vocabulary = Vocabulary(
    "!, {, builtin, caffeinate, command, do, elif, else, env, exec, if, nohup, sudo, then, time, \
     until, while",
);

const IGNORED: Vocabulary = Vocabulary(
    ":, [, [[, }, alias, break, case, cd, continue, declare, done, echo, esac, eval, exit, \
     export, false, fi, for, function, local, popd, printf, pushd, read, readonly, return, \
     select, set, setopt, shift, shopt, source, ., test, trap, true, typeset, unset",
);

const WITH_SUBCOMMAND: Vocabulary = Vocabulary(
    "brew, bun, bunx, cargo, docker, flowbase, fnox, gh, git, go, graphite, gt, just, kubectl, \
     linear, make, mise, moon, moonx, mw, npm, npx, pitchfork, pnpm, poetry, proto, ruff, rustup, \
     sentry, sentry-cli, systemctl, tailscale, uv, uvx, vp, yarn",
);

const WITH_TWO_SUBCOMMANDS: Vocabulary = Vocabulary("flowbase, gh");

const RUNNERS: Vocabulary = Vocabulary("compose, dlx, exec, run");

const FOLLOWED_BY_ARGUMENTS: Vocabulary = Vocabulary("docker exec, docker run, gh api");

const FLAGS_WITHOUT_VALUE: Vocabulary = Vocabulary(
    "-i, -n, -q, -v, -y, --active, --all-extras, --force, --frozen, --isolated, --locked, \
     --no-daemon, --no-pager, --no-project, --no-sync, --non-interactive, --offline, \
     --preserve-status, --foreground, --quiet, --recursive, --silent, --verbose, --yes",
);

const FLAGS_WITH_VALUE: Vocabulary = Vocabulary(
    "-C, -R, -c, -f, -k, -p, -s, -u, --concurrency, --cwd, --dir, --directory, --env-file, \
     --extra, --file, --filter, --group, --if-missing, --kill-after, --log, --only, --package, \
     --profile, --project, --python, --repo, --signal, --with",
);

const QUICK: Vocabulary = Vocabulary(
    "<other>, awk, basename, cat, chmod, column, comm, cp, cut, date, df, diff, dirname, du, \
     egrep, file, find, git add, git branch, git check-ignore, git config, git diff, git grep, \
     git log, git ls-files, git merge-base, git remote, git rev-parse, git show, git stash, \
     git status, grep, head, jq, kill, ln, ls, lsof, mkdir, mv, nl, paste, pgrep, ps, pwd, \
     readlink, realpath, rev, rg, rm, sed, seq, sort, stat, tac, tail, tee, touch, tr, uniq, wc, \
     which, xargs",
);

impl Term<'_> {
    pub(crate) fn precedes_a_command(self) -> bool {
        PREFIXES.contains(self)
    }

    pub(crate) fn is_ignored(self) -> bool {
        IGNORED.contains(self)
    }

    pub(crate) fn has_subcommand(self) -> bool {
        WITH_SUBCOMMAND.contains(self)
    }

    pub(crate) fn has_two_subcommands(self) -> bool {
        WITH_TWO_SUBCOMMANDS.contains(self)
    }

    pub(crate) fn runs_the_next_word(self) -> bool {
        RUNNERS.contains(self)
    }

    pub(crate) fn is_followed_by_arguments(self) -> bool {
        FOLLOWED_BY_ARGUMENTS.contains(self)
    }

    pub(crate) fn is_flag_without_value(self) -> bool {
        FLAGS_WITHOUT_VALUE.contains(self) || self.0.contains('=')
    }

    pub(crate) fn is_flag_with_value(self) -> bool {
        FLAGS_WITH_VALUE.contains(self)
    }

    pub(crate) fn is_quick(self) -> bool {
        QUICK.contains(self)
    }

    pub(crate) fn is_flag(self) -> bool {
        self.0.starts_with('-') && self.0 != "--"
    }

    pub(crate) fn is_assignment(self) -> bool {
        self.0.split_once('=').is_some_and(|(name, _)| {
            !name.is_empty()
                && !name.starts_with(|first: char| first.is_ascii_digit())
                && name
                    .trim_end_matches('+')
                    .chars()
                    .all(|letter| letter.is_ascii_alphanumeric() || letter == '_')
        })
    }

    pub(crate) fn is_safe(self) -> bool {
        let has = |is_wanted: fn(&char) -> bool| self.0.chars().any(|letter| is_wanted(&letter));
        let looks_random = self.0.len() >= 20
            && has(char::is_ascii_digit)
            && has(char::is_ascii_lowercase)
            && has(char::is_ascii_uppercase);
        (1..=40).contains(&self.0.len())
            && !looks_random
            && !self.0.starts_with('-')
            && self
                .0
                .chars()
                .all(|letter| letter.is_ascii_alphanumeric() || "_:.@+#-".contains(letter))
    }
}
