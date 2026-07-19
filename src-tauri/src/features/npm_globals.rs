//! Lists globally-installed npm packages. Under nvm these live PER node version
//! at `<version>/lib/node_modules`, so we enumerate every installed version,
//! not just the active one. Reads the filesystem directly (no npm exec).
//! Removing a package moves its folder to Trash (recoverable) via the shared
//! trash path.

use super::node_versions;
use crate::models::{ScanItem, ScanSection};
use crate::scan;
use std::path::Path;

/// Part of node/npm itself — never offer to remove.
const BUILTINS: &[&str] = &["npm", "corepack", ".bin", "node_modules"];

pub fn scan_sections() -> Vec<ScanSection> {
    node_versions::installed()
        .iter()
        .filter_map(|v| section_for(v))
        .collect()
}

fn section_for(version: &str) -> Option<ScanSection> {
    let modules_dir = node_versions::global_modules_dir(version);
    let mut items = packages_in(&modules_dir, version);
    if items.is_empty() {
        return None;
    }
    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    Some(
        ScanSection::new(
            &format!("npm-{version}"),
            format!("Global packages · node {version} ({})", items.len()),
            items,
        )
        .footnote("Removing a package moves its folder to Trash and frees the space; reinstall with `npm i -g <pkg>`."),
    )
}

fn packages_in(modules_dir: &Path, version: &str) -> Vec<ScanItem> {
    let mut items = Vec::new();
    for entry in scan::child_dirs(modules_dir) {
        let name = entry.file_name().unwrap_or_default().to_string_lossy().into_owned();
        if BUILTINS.contains(&name.as_str()) {
            continue;
        }
        if name.starts_with('@') {
            // Scoped: enumerate packages inside the scope directory.
            for scoped in scan::child_dirs(&entry) {
                let sub = scoped.file_name().unwrap_or_default().to_string_lossy();
                items.push(make_item(&scoped, &format!("{name}/{sub}"), version));
            }
        } else {
            items.push(make_item(&entry, &name, version));
        }
    }
    items
}

fn make_item(dir: &Path, display: &str, version: &str) -> ScanItem {
    let pkg_version = read_version(dir);
    let subtitle = match pkg_version {
        Some(v) => format!("v{v} · node {version}"),
        None => format!("node {version}"),
    };
    ScanItem::new(display, subtitle, Some(dir.to_string_lossy().into_owned()), scan::dir_size(dir))
}

fn read_version(package_dir: &Path) -> Option<String> {
    let data = std::fs::read_to_string(package_dir.join("package.json")).ok()?;
    let obj: serde_json::Value = serde_json::from_str(&data).ok()?;
    obj.get("version").and_then(|v| v.as_str()).map(|s| s.to_string())
}
