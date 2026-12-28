use crate::source::Snippet;

pub(crate) fn is_approved(prose: Snippet<'_>) -> bool {
    prose
        .as_ref()
        .split("Approved by: @")
        .skip(1)
        .any(|username| username.starts_with(|first: char| first.is_ascii_alphanumeric()))
}
