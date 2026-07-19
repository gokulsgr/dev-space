//! Whole-disk overview: capacity (via `df`) plus a category breakdown of what's
//! taking space, each linking to the tab that can reclaim it.

use crate::{paths, scan};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageCategory {
    pub id: String,
    pub label: String,
    pub size_bytes: i64,
    /// Tab id to jump to, if this category maps to a cleanup tab.
    pub tab: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageOverview {
    pub total_bytes: i64,
    pub used_bytes: i64,
    pub free_bytes: i64,
    /// Sum of the reclaimable categories below.
    pub reclaimable_bytes: i64,
    pub categories: Vec<StorageCategory>,
}

pub fn overview() -> StorageOverview {
    let (total, used, free) = disk_capacity();

    let cats = vec![
        category("developer", "Developer (Xcode, npm cache)", developer_bytes(), Some("xcode")),
        category("caches", "Application caches", size(&paths::library().join("Caches")), Some("junk")),
        category("logs", "Logs & saved state", logs_bytes(), Some("junk")),
        category("downloads", "Downloads", size(&paths::downloads()), Some("downloads")),
        category("trash", "Trash", size(&paths::trash()), Some("trash")),
    ];

    let reclaimable = cats.iter().map(|c| c.size_bytes).sum();
    let categories = cats.into_iter().filter(|c| c.size_bytes > 0).collect();

    StorageOverview {
        total_bytes: total,
        used_bytes: used,
        free_bytes: free,
        reclaimable_bytes: reclaimable,
        categories,
    }
}

fn category(id: &str, label: &str, size_bytes: i64, tab: Option<&str>) -> StorageCategory {
    StorageCategory {
        id: id.to_string(),
        label: label.to_string(),
        size_bytes,
        tab: tab.map(String::from),
    }
}

fn size(p: &Path) -> i64 {
    scan::dir_size(p)
}

fn developer_bytes() -> i64 {
    let dev = paths::developer();
    size(&dev.join("Xcode/DerivedData"))
        + size(&dev.join("CoreSimulator/Devices"))
        + size(&dev.join("Xcode/iOS DeviceSupport"))
        + size(&paths::home().join(".npm"))
}

fn logs_bytes() -> i64 {
    size(&paths::library().join("Logs")) + size(&paths::library().join("Saved Application State"))
}

/// Parses `df -k $HOME` → (total, used, free) in bytes for the home volume.
fn disk_capacity() -> (i64, i64, i64) {
    let home = paths::home();
    let out = match crate::sh::run("df", &["-k", &home.to_string_lossy()]) {
        Some(o) if o.success => o,
        _ => return (0, 0, 0),
    };
    // Line 2, whitespace-separated: fs, 1k-blocks, used, available, ...
    let Some(line) = out.stdout.lines().nth(1) else {
        return (0, 0, 0);
    };
    let cols: Vec<&str> = line.split_whitespace().collect();
    if cols.len() < 4 {
        return (0, 0, 0);
    }
    let kib = |s: &str| s.parse::<i64>().unwrap_or(0) * 1024;
    let total = kib(cols[1]);
    let used = kib(cols[2]);
    let free = kib(cols[3]);
    (total, used, free)
}
