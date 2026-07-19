//! Small display helpers shared by the storage features.

use std::time::{SystemTime, UNIX_EPOCH};

/// "3 days ago" / "5 months ago" from a unix-seconds timestamp.
pub fn age_string(modified_secs: Option<u64>) -> String {
    let Some(then) = modified_secs else {
        return String::new();
    };
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(then);
    let secs = now.saturating_sub(then);
    let days = secs / 86_400;
    match days {
        0 => "today".into(),
        1 => "yesterday".into(),
        2..=30 => format!("{days} days ago"),
        31..=364 => format!("{} months ago", days / 30),
        _ => format!("{} years ago", days / 365),
    }
}
