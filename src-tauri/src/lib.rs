//! DevSpace — command surface exposed to the React frontend.
//!
//! Every heavy scan runs on a blocking thread pool so the UI never freezes.
//! Destructive work goes through `trash_cmd` (guarded, Trash-only). To add a
//! feature: write a scanner in `features/`, add a `scan_*` command here and to
//! `generate_handler!`, then register a tab in the React `features` registry.

mod features;
mod fmt;
mod guard;
mod models;
mod paths;
mod scan;
mod sh;
mod trash_cmd;

use features::diskmap::TreeNode;
use features::storage::StorageOverview;
use features::uninstaller::AppEntry;
use models::{ScanSection, TrashOutcome};
use serde::Serialize;
use std::path::{Path, PathBuf};
use trash_cmd::TrashTarget;

/// Runs a blocking closure on Tauri's blocking pool and returns its result.
async fn blocking<T, F>(f: F) -> T
where
    T: Send + 'static,
    F: FnOnce() -> T + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .expect("scan task panicked")
}

// MARK: Full Disk Access

/// Best-effort FDA probe: another app's TCC.db is readable ONLY with Full Disk
/// Access. macOS exposes no official API, so this is the standard heuristic.
#[tauri::command]
fn full_disk_access_granted() -> bool {
    let probe = paths::home().join("Library/Application Support/com.apple.TCC/TCC.db");
    std::fs::File::open(probe).is_ok()
}

#[tauri::command]
fn open_full_disk_access_settings() {
    let _ = std::process::Command::new("/usr/bin/open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")
        .spawn();
}

// MARK: Scans

#[tauri::command]
async fn scan_xcode() -> Vec<ScanSection> {
    blocking(features::xcode::scan_sections).await
}

#[tauri::command]
async fn delete_unavailable_simulators() -> Result<String, String> {
    blocking(features::xcode::delete_unavailable_simulators).await
}

#[tauri::command]
async fn scan_node_modules(root: String, include_extra: bool) -> Vec<ScanSection> {
    blocking(move || features::node_modules::scan_sections(&root, include_extra)).await
}

#[tauri::command]
async fn scan_toolchains() -> Vec<ScanSection> {
    blocking(features::toolchains::scan_sections).await
}

#[tauri::command]
async fn scan_npm_globals() -> Vec<ScanSection> {
    blocking(features::npm_globals::scan_sections).await
}

#[tauri::command]
async fn scan_orphans() -> Vec<ScanSection> {
    blocking(features::orphans::scan_sections).await
}

#[tauri::command]
async fn storage_overview() -> StorageOverview {
    blocking(features::storage::overview).await
}

#[tauri::command]
async fn scan_system_junk() -> Vec<ScanSection> {
    blocking(features::system_junk::scan_sections).await
}

#[tauri::command]
async fn scan_downloads() -> Vec<ScanSection> {
    blocking(features::downloads::scan_sections).await
}

#[tauri::command]
async fn scan_large_files(root: Option<String>, min_bytes: i64) -> Vec<ScanSection> {
    blocking(move || features::large_files::scan_sections(root, min_bytes)).await
}

#[tauri::command]
async fn scan_trash_bins() -> Vec<ScanSection> {
    blocking(features::trash_bins::scan_sections).await
}

/// Permanently empties the given Trash locations. Separate from `trash_items`
/// because this is NOT recoverable — the UI gates it with its own warning.
#[tauri::command]
async fn empty_trash_bins(paths: Vec<String>) -> Vec<TrashOutcome> {
    blocking(move || {
        let bufs: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
        features::trash_bins::empty(bufs)
    })
    .await
}

// MARK: Destructive (Trash-only, guarded)

#[tauri::command]
async fn trash_items(targets: Vec<TrashTarget>) -> Vec<TrashOutcome> {
    blocking(move || trash_cmd::trash_all(targets)).await
}

/// Size of a single path — used to refresh totals after a folder pick.
#[tauri::command]
async fn path_size(path: String) -> i64 {
    blocking(move || scan::dir_size(Path::new(&path))).await
}

/// Builds the treemap size tree for the Disk Map tab.
#[tauri::command]
async fn scan_disk_map(root: Option<String>, min_bytes: i64) -> Option<TreeNode> {
    blocking(move || features::diskmap::build(root, min_bytes)).await
}

/// Reveals a path in Finder (`open -R`). Read-only; no guard needed.
#[tauri::command]
fn reveal_in_finder(path: String) {
    let _ = std::process::Command::new("/usr/bin/open").arg("-R").arg(path).spawn();
}

/// Shows the macOS Quick Look preview for a file (`qlmanage -p`).
#[tauri::command]
fn quick_look(path: String) {
    let _ = std::process::Command::new("/usr/bin/qlmanage").arg("-p").arg(path).spawn();
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VolumeInfo {
    name: String,
    path: String,
}

/// Roots the Disk Map can scan: Home plus any mounted external volumes.
#[tauri::command]
fn list_roots() -> Vec<VolumeInfo> {
    let mut roots = vec![VolumeInfo {
        name: "Home".into(),
        path: paths::home().to_string_lossy().into_owned(),
    }];
    for (name, path) in paths::volumes() {
        roots.push(VolumeInfo { name, path: path.to_string_lossy().into_owned() });
    }
    roots
}

// MARK: Uninstaller

#[tauri::command]
async fn list_apps() -> Vec<AppEntry> {
    blocking(features::uninstaller::list_apps).await
}

#[tauri::command]
async fn app_files(app_path: String, bundle_id: String, name: String) -> Vec<ScanSection> {
    blocking(move || features::uninstaller::app_files(app_path, bundle_id, name)).await
}

// MARK: Apps & Privacy / Startup

#[tauri::command]
async fn scan_apps_privacy() -> Vec<ScanSection> {
    blocking(features::apps_privacy::scan_sections).await
}

#[tauri::command]
async fn scan_startup() -> Vec<ScanSection> {
    blocking(features::startup::scan_sections).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            full_disk_access_granted,
            open_full_disk_access_settings,
            scan_xcode,
            delete_unavailable_simulators,
            scan_node_modules,
            scan_toolchains,
            scan_npm_globals,
            scan_orphans,
            storage_overview,
            scan_system_junk,
            scan_downloads,
            scan_large_files,
            scan_trash_bins,
            empty_trash_bins,
            trash_items,
            path_size,
            scan_disk_map,
            reveal_in_finder,
            quick_look,
            list_roots,
            list_apps,
            app_files,
            scan_apps_privacy,
            scan_startup,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod smoke {
    //! Executes each real scanner end-to-end on the host machine. These don't
    //! assert on counts (that depends on what's installed) — they prove the
    //! scan paths, subprocess calls, and JSON parsing run without panicking,
    //! which the build + launch checks cannot.

    #[test]
    fn scanners_run_without_panicking() {
        let _ = crate::features::xcode::scan_sections();
        let _ = crate::features::toolchains::scan_sections();
        let _ = crate::features::npm_globals::scan_sections();
        let _ = crate::features::orphans::scan_sections();
        let _ = crate::features::storage::overview();
        let _ = crate::features::system_junk::scan_sections();
        let _ = crate::features::downloads::scan_sections();
        let _ = crate::features::trash_bins::scan_sections();
        let _ = crate::features::large_files::scan_sections(Some("/no/such/xyz".into()), 100_000_000);
        let _ = crate::features::diskmap::build(Some("/no/such/xyz".into()), 5_000_000);
        let _ = crate::features::uninstaller::list_apps();
        let _ = crate::features::apps_privacy::scan_sections();
        let _ = crate::features::startup::scan_sections();
        // node_modules with a missing root must return empty, not panic.
        let empty = crate::features::node_modules::scan_sections("/no/such/path/xyz", false);
        assert!(empty.is_empty());
    }
}
