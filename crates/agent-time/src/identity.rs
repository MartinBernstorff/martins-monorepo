use derive_more::{AsRef, Display, From};
use serde::{Deserialize, Serialize};

#[derive(
    AsRef, Clone, Debug, Default, Deserialize, Display, From, PartialEq, Eq, PartialOrd, Ord,
)]
#[as_ref(str)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct SessionId(String);

impl SessionId {
    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

#[derive(
    AsRef, Clone, Debug, Default, Deserialize, Display, From, PartialEq, Eq, PartialOrd, Ord,
)]
#[as_ref(str)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct CallId(String);

#[derive(AsRef, Clone, Debug, Default, Deserialize, Display, From, PartialEq, Eq)]
#[as_ref(str)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct Branch(String);

#[derive(Clone, Debug, Default, Display, From, PartialEq, Eq)]
#[from(String, &str)]
pub(crate) struct AgentName(String);

#[derive(AsRef, Clone, Debug, Default, Deserialize, From, PartialEq, Eq)]
#[as_ref(str)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct WorkingDirectory(String);

#[derive(Clone, Debug, Display, From, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct ProjectName(String);

impl From<&WorkingDirectory> for ProjectName {
    fn from(directory: &WorkingDirectory) -> Self {
        let after = |parents: &str| {
            let parts = format!("/{}", collapsed(directory).0);
            let (_, below) = parts.split_once(parents)?;
            below
                .split('/')
                .next()
                .filter(|name| !name.is_empty())
                .map(ToOwned::to_owned)
        };
        let folder = [
            "/.t3/worktrees/",
            "/.t3/projects/",
            "/orca/workspaces/",
            "/Git/worktrees/",
            "/Git/",
        ]
        .into_iter()
        .find_map(after)
        .unwrap_or_else(|| "other".to_owned());
        Self(
            folder
                .strip_suffix("-worktrees")
                .unwrap_or(&folder)
                .to_owned(),
        )
    }
}

fn collapsed(directory: &WorkingDirectory) -> WorkingDirectory {
    WorkingDirectory(
        directory
            .0
            .split('/')
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join("/"),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(directory: &WorkingDirectory, expected: &ProjectName) {
        assert_eq!(ProjectName::from(directory), *expected, "{directory:?}");
    }

    #[test]
    fn finds_the_project_of_worktrees() {
        check(
            &"/U/m/Git/t3code/.t3/worktrees/app/t3-1/sub".into(),
            &"app".into(),
        );
        check(&"/U/m/Git/t3code/.t3/projects/app".into(), &"app".into());
        check(&"/U/m/Git/t3code/apps/server".into(), &"t3code".into());
        check(&"/U/m/Git/app-worktrees/x".into(), &"app".into());
        check(&"/U/m/Git/worktrees/app/wahoo".into(), &"app".into());
        check(&"/U/m/orca/workspaces/app/wahoo".into(), &"app".into());
        check(&"/private/tmp".into(), &"other".into());
    }

    #[test]
    fn a_folder_of_projects_is_not_a_project() {
        check(&"/U/m/Git".into(), &"other".into());
        check(&"/U/m/Git/worktrees".into(), &"worktrees".into());
        check(&"//U//Git//app".into(), &"app".into());
        check(&"".into(), &"other".into());
    }
}
