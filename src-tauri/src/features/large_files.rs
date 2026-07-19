//! Large & old files finder. Walks a user-chosen root (default: home) for
//! individual files over a size threshold, largest first — a "Finder on
//! steroids" for reclaiming space. Trash-only.

use crate::models::{ScanItem, ScanSection};
use crate::{fmt, paths, scan};
use std::path::Path;

pub fn scan_sections(root: Option<String>, min_bytes: i64) -> Vec<ScanSection> {
    let root_path = match &root {
        Some(r) if !r.is_empty() => Path::new(r).to_path_buf(),
        _ => paths::home(),
    };
    if !root_path.is_dir() {
        return Vec::new();
    }

    let items: Vec<ScanItem> = scan::find_large_files(&root_path, min_bytes)
        .into_iter()
        .take(500) // cap the list; largest 500 is plenty to act on
        .map(|e| {
            let name = e.path.file_name().unwrap_or_default().to_string_lossy().into_owned();
            let age = fmt::age_string(e.modified);
            let subtitle = if age.is_empty() {
                e.path.to_string_lossy().into_owned()
            } else {
                format!("{age} · {}", e.path.to_string_lossy())
            };
            ScanItem::new(name, subtitle, Some(e.path.to_string_lossy().into_owned()), e.size)
        })
        .collect();

    if items.is_empty() {
        return Vec::new();
    }
    vec![ScanSection::new(
        "large-files",
        format!("Files over {} MB under {} ({})", min_bytes / 1_000_000, root_path.file_name().unwrap_or_default().to_string_lossy(), items.len()),
        items,
    )
    .footnote("Individual large files. Review carefully — these can be documents or media you want to keep. Everything goes to Trash (recoverable).")]
}
