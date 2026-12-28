use core::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use crate::error::RunError;

#[derive(Clone, Debug, Default)]
pub(crate) struct Interrupt(Arc<AtomicBool>);

impl Interrupt {
    pub(crate) fn listening() -> Result<Self, RunError> {
        let interrupt = Self::default();
        let raised = interrupt.clone();
        ctrlc::set_handler(move || raised.raise())?;
        Ok(interrupt)
    }

    fn raise(&self) {
        self.0.store(true, Ordering::SeqCst);
    }

    pub(crate) fn is_raised(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }

    pub(crate) fn check(&self) -> Result<(), RunError> {
        if self.is_raised() {
            Err(RunError::Interrupted)
        } else {
            Ok(())
        }
    }
}
