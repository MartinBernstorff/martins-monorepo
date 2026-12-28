use std::collections::BTreeMap;

use derive_more::{AsRef, Display, From};
use thiserror::Error;

use crate::text::{Enclosed, Text};

#[derive(AsRef, Clone, Debug, Display, From, PartialEq, Eq, PartialOrd, Ord)]
#[as_ref(str)]
#[from(String, &str)]
pub(crate) struct Command(String);

#[derive(Clone, Debug, Display, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct VariableName(String);

impl VariableName {
    fn accepts(text: Text<'_>) -> bool {
        let raw = text.as_ref();
        raw.starts_with(|first: char| first.is_ascii_alphabetic() || first == '_')
            && raw
                .chars()
                .all(|letter| letter.is_ascii_alphanumeric() || letter == '_')
    }
}

#[derive(AsRef, Clone, Debug, From, PartialEq, Eq)]
#[as_ref(str)]
#[from(String, &str)]
pub(crate) struct VariableValue(String);

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Declaration {
    name: VariableName,
    value: VariableValue,
}

#[derive(Debug, Error, PartialEq, Eq)]
#[error("variable declaration has no value")]
pub(crate) struct DeclarationWithoutValue;

impl Declaration {
    pub(crate) fn parse(command: &Command) -> Result<Option<Self>, DeclarationWithoutValue> {
        let Some((name, value)) = command
            .0
            .strip_prefix("var")
            .filter(|rest| rest.starts_with(char::is_whitespace))
            .and_then(|rest| rest.split_once('='))
            .map(|(name, value)| (name.trim(), value.trim()))
            .filter(|(name, _)| VariableName::accepts(Text::from(*name)))
        else {
            return Ok(None);
        };
        if value.is_empty() {
            return Err(DeclarationWithoutValue);
        }
        Ok(Some(Self {
            name: VariableName(name.to_owned()),
            value: VariableValue(value.to_owned()),
        }))
    }
}

#[derive(Debug, Error, PartialEq, Eq)]
pub(crate) enum VariableError {
    #[error("undefined variable {0}")]
    Undefined(VariableName),
    #[error("variable {0} is already declared")]
    Redeclared(VariableName),
}

#[derive(Debug, Default)]
pub(crate) struct Scope(BTreeMap<VariableName, VariableValue>);

impl Scope {
    pub(crate) fn declare(&mut self, declaration: &Declaration) -> Result<(), VariableError> {
        if self.0.contains_key(&declaration.name) {
            return Err(VariableError::Redeclared(declaration.name.clone()));
        }
        let expanded = self.interpolated(Text::from(declaration.value.as_ref()))?;
        self.0
            .extend([(declaration.name.clone(), VariableValue(expanded.0))]);
        Ok(())
    }

    pub(crate) fn expand(&self, command: &Command) -> Result<Command, VariableError> {
        self.interpolated(Text::from(command.as_ref()))
            .map(|expanded| Command(expanded.0))
    }

    fn interpolated(&self, source: Text<'_>) -> Result<Interpolated, VariableError> {
        let mut expanded = String::new();
        let mut remaining = source;
        while let Some(Enclosed {
            before,
            inner,
            after,
        }) = remaining.enclosed("{{".into(), "}}".into(), VariableName::accepts)
        {
            let name = VariableName(inner.to_string());
            let Some(value) = self.0.get(&name) else {
                return Err(VariableError::Undefined(name));
            };
            expanded.push_str(before.as_ref());
            expanded.push_str(&value.0);
            remaining = after;
        }
        expanded.push_str(remaining.as_ref());
        Ok(Interpolated(expanded))
    }
}

struct Interpolated(String);
