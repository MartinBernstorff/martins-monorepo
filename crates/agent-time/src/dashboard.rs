use derive_more::{Display, From};
use serde_json::{Value, from_str, json};

use crate::error::TrackError;
use crate::http::{Answer, Authorization, Endpoint, Patience, Post};
use crate::loki::Token;

#[derive(Debug, Display)]
pub(crate) struct DashboardLink(String);

#[derive(Clone, Display, From)]
pub(crate) struct GrafanaUrl(String);

pub(crate) fn push(url: &GrafanaUrl, token: &Token) -> Result<DashboardLink, TrackError> {
    let dashboard: Value = from_str(include_str!("../dashboard/agent-time.json"))?;
    let root = url.0.trim_end_matches('/');
    let mut response = Post {
        endpoint: &Endpoint::from(format!("{root}/api/dashboards/db")),
        authorization: &Authorization::from(format!("Bearer {token}")),
        body: &json!({ "dashboard": dashboard, "overwrite": true }),
        patience: Patience::Unlimited,
    }
    .send()?;
    let status = response.status();
    let text = response.body_mut().read_to_string()?;
    if !status.is_success() {
        return Err(TrackError::GrafanaRejected(status, Answer::from(text)));
    }
    let answer: Value = from_str(&text)?;
    let path = answer
        .get("url")
        .and_then(Value::as_str)
        .unwrap_or_default();
    Ok(DashboardLink(format!("{root}{path}")))
}
