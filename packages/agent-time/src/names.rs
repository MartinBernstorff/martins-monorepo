//! Names of the commands in a shell call: program and subcommand, never arguments.

const UNPARSED: &str = "<unparsed>";
const OTHER: &str = "<other>";

/// Words that precede a command without being one.
const PREFIXES: &[&str] = &[
    "!",
    "{",
    "builtin",
    "caffeinate",
    "command",
    "do",
    "elif",
    "else",
    "env",
    "exec",
    "if",
    "nohup",
    "sudo",
    "then",
    "time",
    "until",
    "while",
];
/// Shell syntax and builtins that never take meaningful time.
const IGNORED: &[&str] = &[
    ":", "[", "[[", "}", "alias", "break", "case", "cd", "continue", "declare", "done", "echo", "esac",
    "eval", "exit", "export", "false", "fi", "for", "function", "local", "popd", "printf", "pushd", "read",
    "readonly", "return", "select", "set", "setopt", "shift", "shopt", "source", ".", "test", "trap", "true",
    "typeset", "unset",
];
const WITH_SUBCOMMAND: &[&str] = &[
    "brew",
    "bun",
    "bunx",
    "cargo",
    "docker",
    "flowbase",
    "fnox",
    "gh",
    "git",
    "go",
    "graphite",
    "gt",
    "just",
    "kubectl",
    "linear",
    "make",
    "mise",
    "moon",
    "moonx",
    "mw",
    "npm",
    "npx",
    "pitchfork",
    "pnpm",
    "poetry",
    "proto",
    "ruff",
    "rustup",
    "sentry",
    "sentry-cli",
    "systemctl",
    "tailscale",
    "uv",
    "uvx",
    "vp",
    "yarn",
];
/// Programs whose second subcommand matters, as in `gh pr view`.
const TWO_LEVEL_PROGRAMS: &[&str] = &["flowbase", "gh"];
/// Subcommands that run something named by the next word, as in `moon run a:b`.
const RUNNERS: &[&str] = &["compose", "dlx", "exec", "run"];
/// Subcommands whose next word is an argument.
const LAST_LEVEL: &[&str] = &["docker exec", "docker run", "gh api"];
const FLAGS_WITHOUT_VALUE: &[&str] = &[
    "-i",
    "-n",
    "-q",
    "-v",
    "-y",
    "--active",
    "--all-extras",
    "--force",
    "--frozen",
    "--isolated",
    "--locked",
    "--no-daemon",
    "--no-pager",
    "--no-project",
    "--no-sync",
    "--non-interactive",
    "--offline",
    "--preserve-status",
    "--foreground",
    "--quiet",
    "--recursive",
    "--silent",
    "--verbose",
    "--yes",
];
const FLAGS_WITH_VALUE: &[&str] = &[
    "-C",
    "-R",
    "-c",
    "-f",
    "-k",
    "-p",
    "-s",
    "-u",
    "--concurrency",
    "--cwd",
    "--dir",
    "--directory",
    "--env-file",
    "--extra",
    "--file",
    "--filter",
    "--group",
    "--if-missing",
    "--kill-after",
    "--log",
    "--only",
    "--package",
    "--profile",
    "--project",
    "--python",
    "--repo",
    "--signal",
    "--with",
];

pub fn command_names(command: &str) -> Vec<String> {
    let text = without_heredocs(command);
    let mut parser = Parser { chars: text.chars().collect(), pos: 0, open_cases: 0, names: Vec::new() };
    if parser.list(None).is_err() {
        return vec![UNPARSED.to_owned()];
    }
    parser.names.dedup();
    parser.names
}

/// Drops heredoc bodies. Without a terminator the rest is dropped, so a body never leaks.
fn without_heredocs(command: &str) -> String {
    let mut kept = String::new();
    let mut lines = command.split('\n');
    while let Some(line) = lines.next() {
        kept.push_str(line);
        kept.push('\n');
        for terminator in heredoc_terminators(line) {
            for body in lines.by_ref() {
                let body = body.trim_start();
                if body.trim_end() == terminator {
                    break;
                }
                // `EOF)"` ends a heredoc inside a command substitution.
                if let Some(rest) = body.strip_prefix(terminator.as_str())
                    && rest.starts_with([')', '"', '\'', ';'])
                {
                    kept.push_str(rest);
                    kept.push('\n');
                    break;
                }
            }
        }
    }
    kept
}

fn heredoc_terminators(line: &str) -> Vec<String> {
    let mut found = Vec::new();
    let mut rest = line;
    while let Some(at) = rest.find("<<") {
        rest = &rest[at + 2..];
        if let Some(here_string) = rest.strip_prefix('<') {
            rest = here_string;
            continue;
        }
        let word: String = rest
            .trim_start_matches('-')
            .trim_start()
            .trim_start_matches(['\'', '"', '\\'])
            .chars()
            .take_while(|c| c.is_alphanumeric() || *c == '_')
            .collect();
        if word.starts_with(|c: char| c.is_alphabetic() || c == '_') {
            found.push(word);
        }
    }
    found
}

struct Unbalanced;

struct Parser {
    chars: Vec<char>,
    pos: usize,
    open_cases: usize,
    names: Vec<String>,
}

#[derive(Default)]
struct Command {
    words: Vec<String>,
    word: Option<String>,
    /// The next word is the target of a redirect.
    redirecting: bool,
}

impl Command {
    fn push(&mut self, c: char) {
        self.word.get_or_insert_default().push(c);
    }

    fn end_word(&mut self) {
        if let Some(word) = self.word.take()
            && !std::mem::take(&mut self.redirecting)
        {
            self.words.push(word);
        }
    }
}

impl Parser {
    fn peek(&self, ahead: usize) -> Option<char> {
        self.chars.get(self.pos + ahead).copied()
    }

    fn next(&mut self) -> Option<char> {
        let c = self.peek(0);
        self.pos += 1;
        c
    }

    fn eat(&mut self, c: char) -> bool {
        let found = self.peek(0) == Some(c);
        self.pos += usize::from(found);
        found
    }

    fn finish(&mut self, command: &mut Command) {
        command.end_word();
        if let Some(name) = name_of(&std::mem::take(command).words) {
            self.names.push(name);
        }
    }

    /// Reads commands until `closing`, or until the end of the text.
    fn list(&mut self, closing: Option<char>) -> Result<(), Unbalanced> {
        let mut command = Command::default();
        loop {
            let Some(c) = self.next() else {
                self.finish(&mut command);
                return if closing.is_none() { Ok(()) } else { Err(Unbalanced) };
            };
            match c {
                ' ' | '\t' | '\r' => self.end_word(&mut command),
                '\n' | '|' => self.finish(&mut command),
                ';' => {
                    self.finish(&mut command);
                    if self.eat(';') && self.open_cases > 0 {
                        self.case_pattern();
                    }
                }
                '&' if self.peek(0) == Some('>') => command.end_word(),
                '&' => self.finish(&mut command),
                '<' | '>' => self.redirect(&mut command)?,
                '(' => self.open_paren(&mut command)?,
                ')' => {
                    self.finish(&mut command);
                    if closing == Some(')') {
                        return Ok(());
                    }
                }
                '#' if command.word.is_none() => {
                    while self.peek(0).is_some_and(|c| c != '\n') {
                        self.pos += 1;
                    }
                }
                '\\' => {
                    if let Some(escaped) = self.next()
                        && escaped != '\n'
                    {
                        command.push(escaped);
                    }
                }
                '\'' => {
                    command.word.get_or_insert_default();
                    loop {
                        match self.next().ok_or(Unbalanced)? {
                            '\'' => break,
                            quoted => command.push(quoted),
                        }
                    }
                }
                '"' => self.double_quoted(&mut command)?,
                '`' => self.backticks(&mut command)?,
                '$' => self.dollar(&mut command)?,
                other => command.push(other),
            }
        }
    }

    fn end_word(&mut self, command: &mut Command) {
        command.end_word();
        let words = &command.words;
        if words.last().is_some_and(|word| word == "in") && words.first().is_some_and(|word| word == "case") {
            command.words.clear();
            self.open_cases += 1;
            self.case_pattern();
        } else if words.last().is_some_and(|word| word == "[[") {
            command.words.clear();
            while self.peek(0).is_some() && !(self.peek(0) == Some(']') && self.peek(1) == Some(']')) {
                self.pos += 1;
            }
            self.pos += 2;
        }
    }

    /// Skips the `pattern)` that starts a branch of a `case`.
    fn case_pattern(&mut self) {
        while self.peek(0).is_some_and(char::is_whitespace) {
            self.pos += 1;
        }
        if self.chars[self.pos.min(self.chars.len())..].starts_with(&['e', 's', 'a', 'c']) {
            self.pos += 4;
            self.open_cases -= 1;
            return;
        }
        while self.next().is_some_and(|c| c != ')') {}
    }

    fn redirect(&mut self, command: &mut Command) -> Result<(), Unbalanced> {
        if command.word.as_ref().is_some_and(|word| word.chars().all(|c| c.is_ascii_digit())) {
            command.word = None;
        }
        command.end_word();
        if self.eat('(') {
            command.push('$');
            return self.list(Some(')'));
        }
        while self.peek(0).is_some_and(|c| matches!(c, '<' | '>' | '&' | '|' | '-')) {
            self.pos += 1;
        }
        command.redirecting = true;
        Ok(())
    }

    fn open_paren(&mut self, command: &mut Command) -> Result<(), Unbalanced> {
        let is_array = command.word.as_ref().is_some_and(|word| word.ends_with('='));
        if is_array || self.peek(0) == Some('(') {
            return self.skip_balanced('(', ')');
        }
        if self.eat(')') {
            *command = Command::default();
            return Ok(());
        }
        self.finish(command);
        self.list(Some(')'))
    }

    fn double_quoted(&mut self, command: &mut Command) -> Result<(), Unbalanced> {
        command.word.get_or_insert_default();
        loop {
            match self.next().ok_or(Unbalanced)? {
                '"' => return Ok(()),
                '\\' => command.push(self.next().ok_or(Unbalanced)?),
                '`' => self.backticks(command)?,
                '$' if self.peek(0) != Some('\'') => self.dollar(command)?,
                quoted => command.push(quoted),
            }
        }
    }

    fn backticks(&mut self, command: &mut Command) -> Result<(), Unbalanced> {
        command.push('$');
        loop {
            match self.next().ok_or(Unbalanced)? {
                '`' => return Ok(()),
                '\\' => self.pos += 1,
                _ => {}
            }
        }
    }

    /// Expansions leave a `$` in the word, which keeps it out of the names.
    fn dollar(&mut self, command: &mut Command) -> Result<(), Unbalanced> {
        command.push('$');
        match (self.peek(0), self.peek(1)) {
            (Some('('), Some('(')) => {
                self.pos += 1;
                self.skip_balanced('(', ')')
            }
            (Some('('), _) => {
                self.pos += 1;
                self.list(Some(')'))
            }
            (Some('{'), _) => {
                self.pos += 1;
                self.skip_balanced('{', '}')
            }
            _ => Ok(()),
        }
    }

    fn skip_balanced(&mut self, open: char, close: char) -> Result<(), Unbalanced> {
        let mut depth = 1;
        while depth > 0 {
            let c = self.next().ok_or(Unbalanced)?;
            depth += i32::from(c == open) - i32::from(c == close);
        }
        Ok(())
    }
}

fn name_of(words: &[String]) -> Option<String> {
    let words: Vec<&str> = words.iter().map(String::as_str).collect();
    let words = without_wrappers(&words);
    let (first, args) = words.split_first()?;
    let program = first.rsplit('/').next().unwrap_or(first);
    if IGNORED.contains(&program) || (program == "command" && args.first() == Some(&"-v")) {
        return None;
    }
    if !is_safe(program) {
        return Some(OTHER.to_owned());
    }
    if program.starts_with("python")
        && let ["-m", module, ..] = args
        && is_safe(module)
    {
        return Some(format!("{program} -m {module}"));
    }
    let mut name = program.to_owned();
    if WITH_SUBCOMMAND.contains(&program) {
        let mut depth = if TWO_LEVEL_PROGRAMS.contains(&program) { 2 } else { 1 };
        let mut rest = args;
        while depth > 0 {
            let Some((subcommand, after)) = without_flags(rest).and_then(|rest| rest.split_first()) else {
                break;
            };
            if !is_safe(subcommand) {
                break;
            }
            name.push(' ');
            name.push_str(subcommand);
            if name.matches(' ').count() == 1 && RUNNERS.contains(subcommand) {
                depth = 2;
            }
            if LAST_LEVEL.contains(&name.as_str()) {
                break;
            }
            depth -= 1;
            rest = after;
        }
    }
    Some(name)
}

fn without_wrappers<'a, 'b>(mut words: &'a [&'b str]) -> &'a [&'b str] {
    loop {
        let Some((first, args)) = words.split_first() else { return words };
        let program = first.rsplit('/').next().unwrap_or(first);
        let after_separator = || args.iter().position(|word| *word == "--").map(|at| &args[at + 1..]);
        let inner = match (program, args.first().copied()) {
            _ if is_assignment(first) => Some(args),
            ("command", Some("-v" | "-V")) => None,
            ("time", Some("-p")) => Some(&args[1..]),
            _ if PREFIXES.contains(&program) => without_flags(args),
            ("mise", Some("exec" | "x")) | ("fnox", Some("exec" | "run")) => after_separator(),
            ("uv", Some("run")) => match without_flags(&args[1..]) {
                Some(["--", inner @ ..]) => Some(inner),
                inner => inner,
            },
            ("timeout" | "gtimeout", _) => without_flags(args).and_then(|args| args.get(1..)),
            _ => None,
        };
        match inner {
            Some(inner) if !inner.is_empty() => words = inner,
            Some(_) if PREFIXES.contains(&program) || is_assignment(first) => return &[],
            _ => return words,
        }
    }
}

/// Skips leading flags. After an unknown flag, the next word can be its value, so there is no answer.
fn without_flags<'a, 'b>(mut args: &'a [&'b str]) -> Option<&'a [&'b str]> {
    while let Some((first, rest)) = args.split_first() {
        if !first.starts_with('-') || *first == "--" {
            break;
        }
        args = if FLAGS_WITH_VALUE.contains(first) {
            rest.get(1..).unwrap_or(&[])
        } else if FLAGS_WITHOUT_VALUE.contains(first) || first.contains('=') {
            rest
        } else {
            return None;
        };
    }
    Some(args)
}

fn is_assignment(word: &str) -> bool {
    word.split_once('=').is_some_and(|(name, _)| {
        !name.is_empty()
            && !name.starts_with(|c: char| c.is_ascii_digit())
            && name.trim_end_matches('+').chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    })
}

/// Rejects anything that is not plainly a command name, including text that looks like a token.
fn is_safe(word: &str) -> bool {
    let has = |test: fn(&char) -> bool| word.chars().any(|c| test(&c));
    let looks_random = word.len() >= 20
        && has(char::is_ascii_digit)
        && has(char::is_ascii_lowercase)
        && has(char::is_ascii_uppercase);
    (1..=40).contains(&word.len())
        && !looks_random
        && !word.starts_with('-')
        && word.chars().all(|c| c.is_ascii_alphanumeric() || "_:.@+#-".contains(c))
}

#[cfg(test)]
mod tests {
    use super::command_names;

    #[track_caller]
    fn check(command: &str, expected: &[&str]) {
        assert_eq!(command_names(command), expected, "{command}");
    }

    #[test]
    fn keeps_program_and_subcommand_in_order() {
        check("moon run backend:types", &["moon run backend:types"]);
        check(
            "cd app && git -C /x status --short | head -5; gh pr view 61",
            &["git status", "head", "gh pr view"],
        );
        check("/usr/bin/grep -r foo . || ./scripts/build.sh a b", &["grep", "build.sh"]);
        check("python3 -m pytest tests", &["python3 -m pytest"]);
        check("npm run build & wait", &["npm run build", "wait"]);
    }

    #[test]
    fn removes_wrappers() {
        check("mise exec -- fnox exec --only KEY -- uv run --frozen pytest -x", &["pytest"]);
        check("timeout 60 moon run a:b", &["moon run a:b"]);
        check("timeout -k 5 1m uv run --with x ruff check .", &["ruff check"]);
        check("FOO=bar sudo -n env A=1 cargo test", &["cargo test"]);
        check("/usr/bin/time -p mise x node@26 -- node x.js; time (ls)", &["node", "ls"]);
        check("mise run backend-test", &["mise run backend-test"]);
        check("moon run 'backend:#pre-push'", &["moon run backend:#pre-push"]);
    }

    #[test]
    fn ignores_heredocs_and_redirects() {
        check("python3 - <<'EOF' 2>&1 | tail -3\nimport secret\nrm -rf\nEOF\nls", &["python3", "tail", "ls"]);
        check("cat <<-END > out.txt\n\tgit push\n\tEND\ngit add .", &["cat", "git add"]);
        check("moon run a:b >/tmp/log 2>&1 &>> x < in", &["moon run a:b"]);
        check("git commit -m \"$(cat <<'EOF'\nfix: it's (done)\nEOF\n)\"", &["cat", "git commit"]);
        check("cat <<EOF\nnever closed\npassword", &["cat"]);
        check("wc -l <<< secret", &["wc"]);
    }

    #[test]
    fn reads_shell_syntax() {
        check("for f in a b; do rg x $f; done", &["rg"]);
        check("if [[ a && b ]]; then ls; else rm x; fi", &["ls", "rm"]);
        check("X=$(git rev-parse HEAD) && echo \"$(date) $((1+2)) ${X:-y}\"", &["git rev-parse", "date"]);
        check("(cd x && pnpm install)", &["pnpm install"]);
        check("case $x in a|b) ls;; *) pwd;; esac; wc", &["ls", "pwd", "wc"]);
        check("f() { ls; }; diff <(sort a) <(uniq b)", &["ls", "sort", "uniq", "diff"]);
        check("# git push\nls \\\n  -la # rm", &["ls"]);
        check("arr=(git push); until curl x; do sleep 5; done", &["curl", "sleep"]);
    }

    #[test]
    fn never_reports_arguments() {
        check("curl -H 'Authorization: Bearer abc' https://x.y", &["curl"]);
        check("gh -R me/private pr list", &["gh pr list"]);
        check("git \"$TOKEN\"", &["git"]);
        check("docker run --name db postgres; docker compose up", &["docker run", "docker compose up"]);
        check("gh api -X POST repos/a/b; gh --unknown value pr", &["gh api", "gh"]);
        check("uv run --unknown value pytest; sudo --unknown value ls", &["uv run", "sudo"]);
        check("$CMD x; 'a b' c", &["<other>"]);
        check("aB3dE6gH9jK2mN5pQ8sT1vW4", &["<other>"]);
        check("echo 'unbalanced", &["<unparsed>"]);
        check("cd x", &[]);
    }
}
