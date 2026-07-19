//! Shared data types crossing the Rust ↔ React boundary. Serialized to
//! camelCase JSON so the TypeScript side reads them naturally.

use serde::Serialize;
use uuid::Uuid;

/// A single reclaimable thing: a folder, a cache, a package. The common
/// currency of every scanner so the UI can stay generic.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanItem {
    pub id: String,
    /// Display name, e.g. "DerivedData" or "my-project / node_modules".
    pub title: String,
    /// Secondary line, e.g. the full path or the owning node version.
    pub subtitle: String,
    /// Absolute filesystem path this item represents (None for info-only rows).
    pub path: Option<String>,
    /// Size in bytes. Stays well under 2^53 so JS number precision is safe.
    pub size_bytes: i64,
    /// Irreplaceable items (Xcode Archives, live simulators) render with a
    /// warning and are never pre-selected or batch-deleted.
    pub is_risky: bool,
}

impl ScanItem {
    pub fn new(title: impl Into<String>, subtitle: impl Into<String>, path: Option<String>, size_bytes: i64) -> Self {
        ScanItem {
            id: Uuid::new_v4().to_string(),
            title: title.into(),
            subtitle: subtitle.into(),
            path,
            size_bytes,
            is_risky: false,
        }
    }

    pub fn risky(mut self) -> Self {
        self.is_risky = true;
        self
    }
}

/// A titled group of items within a feature (e.g. Xcode's "Regenerable" vs
/// "Irreplaceable").
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSection {
    pub id: String,
    pub title: String,
    pub footnote: Option<String>,
    pub items: Vec<ScanItem>,
    /// When false, items can only be acted on one at a time (risky sections).
    pub allows_batch: bool,
    /// When false, items are informational only (no checkboxes) — read-only tabs.
    pub selectable: bool,
}

impl ScanSection {
    pub fn new(id: &str, title: impl Into<String>, items: Vec<ScanItem>) -> Self {
        ScanSection {
            id: id.to_string(),
            title: title.into(),
            footnote: None,
            items,
            allows_batch: true,
            selectable: true,
        }
    }

    pub fn footnote(mut self, note: impl Into<String>) -> Self {
        self.footnote = Some(note.into());
        self
    }

    pub fn no_batch(mut self) -> Self {
        self.allows_batch = false;
        self
    }

    pub fn read_only(mut self) -> Self {
        self.selectable = false;
        self
    }
}

/// Outcome of a trash operation, returned to the UI so it can drop removed rows.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashOutcome {
    pub id: String,
    pub succeeded: bool,
    pub error: Option<String>,
}
