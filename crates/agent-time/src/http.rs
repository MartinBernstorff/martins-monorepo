use core::time::Duration;

use derive_more::{Display, From};
use serde_json::Value;
use ureq::http::Response;
use ureq::{Agent, Body, Error as HttpError};

#[derive(Clone, Debug, Display, From)]
pub(crate) struct Endpoint(String);

#[derive(Display, From)]
#[from(String)]
pub(crate) struct Authorization(String);

#[derive(Debug, Display, From)]
#[from(String, &str)]
pub(crate) struct Answer(String);

#[derive(Clone, Copy, Debug)]
pub(crate) enum Patience {
    HalfAMinute,
    Unlimited,
}

pub(crate) struct Post<'request> {
    pub endpoint: &'request Endpoint,
    pub authorization: &'request Authorization,
    pub body: &'request Value,
    pub patience: Patience,
}

impl Post<'_> {
    pub(crate) fn send(self) -> Result<Response<Body>, HttpError> {
        let agent = Agent::new_with_config(
            Agent::config_builder()
                .http_status_as_error(false)
                .timeout_global(match self.patience {
                    Patience::HalfAMinute => Some(Duration::from_secs(30)),
                    Patience::Unlimited => None,
                })
                .build(),
        );
        agent
            .post(self.endpoint.to_string())
            .header("Authorization", self.authorization.to_string())
            .header("Content-Type", "application/json")
            .send(self.body.to_string().as_bytes())
    }
}
