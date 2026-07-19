//! App uninstaller: pick an installed app and remove it AND its associated
//! files (caches, preferences, application support, containers, logs, saved
//! state, launch agents) — the CleanMyMac-style clean uninstall. Everything
//! moves to Trash (recoverable); the .app bundle is permitted by a narrow
//! PathGuard carve-out.

use crate::models::{ScanItem, ScanSection};
use crate::{paths, scan, sh};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppEntry {
    pub name: String,
    pub bundle_id: String,
    pub path: String,
    pub size_bytes: i64,
}

const APP_DIRS: &[&str] = &["/Applications", "/Applications/Utilities"];

/// Lists installed apps (excludes Apple's bundled system apps to avoid users
/// trashing core apps). Sorted largest first.
pub fn list_apps() -> Vec<AppEntry> {
    let mut apps = Vec::new();
    let mut dirs: Vec<PathBuf> = APP_DIRS.iter().map(PathBuf::from).collect();
    dirs.push(paths::home().join("Applications"));

    for dir in dirs {
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for entry in rd.filter_map(Result::ok) {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("app") {
                    continue;
                }
                let bundle_id = bundle_id(&path).unwrap_or_default();
                // Skip Apple's own apps — never offer to uninstall those.
                if bundle_id.starts_with("com.apple.") {
                    continue;
                }
                apps.push(AppEntry {
                    name: path.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
                    bundle_id,
                    path: path.to_string_lossy().into_owned(),
                    size_bytes: scan::dir_size(&path),
                });
            }
        }
    }
    apps.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    apps
}

/// All files that belong to an app: the bundle itself plus everything under
/// ~/Library keyed by its bundle id or name. Returned as a single section the
/// UI can review and trash together.
pub fn app_files(app_path: String, bundle_id: String, name: String) -> Vec<ScanSection> {
    let mut items = Vec::new();

    // 1) The app bundle.
    let bundle = Path::new(&app_path);
    if bundle.exists() {
        items.push(
            ScanItem::new(
                format!("{name} (application)"),
                app_path.clone(),
                Some(app_path.clone()),
                scan::dir_size(bundle),
            )
            .risky(),
        );
    }

    // 2) Associated support files under ~/Library.
    let home = paths::home();
    let library_dirs = [
        "Library/Application Support",
        "Library/Caches",
        "Library/Preferences",
        "Library/Logs",
        "Library/Containers",
        "Library/HTTPStorages",
        "Library/Saved Application State",
        "Library/WebKit",
        "Library/LaunchAgents",
    ];
    let bid = bundle_id.to_lowercase();
    let name_key = name.to_lowercase();

    for sub in library_dirs {
        let dir = home.join(sub);
        for child in scan::child_dirs(&dir) {
            if matches_app(&child, &bid, &name_key) {
                let size = scan::dir_size(&child);
                items.push(ScanItem::new(
                    child.file_name().unwrap_or_default().to_string_lossy(),
                    child.to_string_lossy(),
                    Some(child.to_string_lossy().into_owned()),
                    size,
                ));
            }
        }
        // Preference plists are files, not dirs.
        if sub.ends_with("Preferences") {
            if let Ok(rd) = std::fs::read_dir(&dir) {
                for e in rd.filter_map(Result::ok) {
                    let p = e.path();
                    if p.extension().and_then(|x| x.to_str()) == Some("plist")
                        && matches_app(&p, &bid, &name_key)
                    {
                        items.push(ScanItem::new(
                            p.file_name().unwrap_or_default().to_string_lossy(),
                            p.to_string_lossy(),
                            Some(p.to_string_lossy().into_owned()),
                            scan::dir_size(&p),
                        ));
                    }
                }
            }
        }
    }

    if items.is_empty() {
        return Vec::new();
    }
    vec![ScanSection::new(
        "uninstall",
        format!("{name} — {} item(s)", items.len()),
        items,
    )
    .footnote("The app bundle plus its support files. Everything moves to Trash (recoverable).")]
}

fn matches_app(path: &Path, bundle_id_lc: &str, name_lc: &str) -> bool {
    let file = path.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
    if !bundle_id_lc.is_empty() && (file == bundle_id_lc || file.starts_with(&format!("{bundle_id_lc}."))) {
        return true;
    }
    // Fall back to an exact name match to avoid over-matching (e.g. "Slack").
    !name_lc.is_empty() && file == name_lc
}

fn bundle_id(app: &Path) -> Option<String> {
    let plist = app.join("Contents/Info");
    let out = sh::run("defaults", &["read", &plist.to_string_lossy(), "CFBundleIdentifier"])?;
    if !out.success {
        return None;
    }
    let id = out.stdout.trim().to_string();
    (!id.is_empty()).then_some(id)
}
