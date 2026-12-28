//! Creates or replaces the dashboard in Grafana.

use anyhow::{Result, bail};
use serde_json::{Value, json};

const DASHBOARD: &str = include_str!("../dashboard/agent-time.json");

/// Returns the link to the dashboard.
pub fn push(url: &str, token: &str) -> Result<String> {
    let dashboard: Value = serde_json::from_str(DASHBOARD)?;
    let url = url.trim_end_matches('/');
    let mut response = ureq::post(format!("{url}/api/dashboards/db"))
        .config()
        .http_status_as_error(false)
        .build()
        .header("Authorization", &format!("Bearer {token}"))
        .header("Content-Type", "application/json")
        .send(json!({ "dashboard": dashboard, "overwrite": true }).to_string().as_bytes())?;
    let status = response.status();
    let body = response.body_mut().read_to_string()?;
    if !status.is_success() {
        bail!("Grafana answered {status}: {body}");
    }
    let answer: Value = serde_json::from_str(&body)?;
    Ok(format!("{url}{}", answer["url"].as_str().unwrap_or_default()))
}
