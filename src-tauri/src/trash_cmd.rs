//! The single choke point for destructive actions.
//!
//! Everything moves to the macOS Trash (recoverable) via the `trash` crate.
//! There is no permanent delete and no `sudo` anywhere in DevSpace. Every path
//! is validated by `guard` before it is touched.

use crate::guard;
use crate::models::TrashOutcome;
use std::path::Path;

/// Item to trash: the UI's id (so we can report per-item results) + its path.
#[derive(serde::Deserialize)]
pub struct TrashTarget {
    pub id: String,
    pub path: String,
}

pub fn trash_one(id: &str, path: &str) -> TrashOutcome {
    let p = Path::new(path);

    if let guard::Verdict::Denied(reason) = guard::evaluate(p) {
        return TrashOutcome {
            id: id.to_string(),
            succeeded: false,
            error: Some(reason),
        };
    }

    match trash::delete(p) {
        Ok(_) => TrashOutcome {
            id: id.to_string(),
            succeeded: true,
            error: None,
        },
        Err(e) => TrashOutcome {
            id: id.to_string(),
            succeeded: false,
            error: Some(e.to_string()),
        },
    }
}

/// Trashes many items, never stopping on the first failure.
pub fn trash_all(targets: Vec<TrashTarget>) -> Vec<TrashOutcome> {
    targets.iter().map(|t| trash_one(&t.id, &t.path)).collect()
}
