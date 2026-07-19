//! Xcode & simulator storage — usually the biggest reclaimable win. Split into
//! a REGENERABLE section (safe; Xcode rebuilds it) and an IRREPLACEABLE section
//! (Archives, live simulators — individual confirmation, never batched).

use crate::models::{ScanItem, ScanSection};
use crate::{paths, scan, sh};
use std::path::{Path, PathBuf};

pub fn scan_sections() -> Vec<ScanSection> {
    let mut sections = vec![regenerable(), irreplaceable()];
    sections.retain(|s| !s.items.is_empty());
    sections
}

fn regenerable() -> ScanSection {
    let dev = paths::developer();
    let mut items: Vec<ScanItem> = Vec::new();

    // DerivedData — one item per project build folder.
    let derived = dev.join("Xcode/DerivedData");
    for project in scan::child_dirs(&derived) {
        let size = scan::dir_size(&project);
        if size == 0 {
            continue;
        }
        items.push(ScanItem::new(
            friendly_derived_name(&project),
            project.to_string_lossy(),
            Some(project.to_string_lossy().into_owned()),
            size,
        ));
    }

    // DeviceSupport per platform — each OS version is its own item.
    for platform in ["iOS", "watchOS", "tvOS", "xrOS"] {
        let root = dev.join(format!("Xcode/{platform} DeviceSupport"));
        for version in scan::child_dirs(&root) {
            let size = scan::dir_size(&version);
            if size == 0 {
                continue;
            }
            let vname = version.file_name().unwrap_or_default().to_string_lossy();
            items.push(ScanItem::new(
                format!("{platform} DeviceSupport — {vname}"),
                version.to_string_lossy(),
                Some(version.to_string_lossy().into_owned()),
                size,
            ));
        }
    }

    // Simulator caches.
    let sim_caches = dev.join("CoreSimulator/Caches");
    let sc_size = scan::dir_size(&sim_caches);
    if sc_size > 0 {
        items.push(ScanItem::new(
            "CoreSimulator Caches",
            sim_caches.to_string_lossy(),
            Some(sim_caches.to_string_lossy().into_owned()),
            sc_size,
        ));
    }

    // Unavailable simulator devices (safe — runtime already gone).
    for dev_sim in list_devices().into_iter().filter(|d| !d.is_available) {
        if let Some(path) = &dev_sim.data_path {
            let size = scan::dir_size(Path::new(path));
            if size == 0 {
                continue;
            }
            items.push(ScanItem::new(
                format!("Unavailable simulator — {} ({})", dev_sim.name, dev_sim.runtime_display()),
                path.clone(),
                Some(path.clone()),
                size,
            ));
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    ScanSection::new("regenerable", "Regenerable — safe to clear", items)
        .footnote("Xcode rebuilds these on the next build/run. Clearing them only costs time, not data.")
}

fn irreplaceable() -> ScanSection {
    let dev = paths::developer();
    let mut items: Vec<ScanItem> = Vec::new();

    // Archives — dSYMs for crash symbolication + App Store resubmission.
    let archives = dev.join("Xcode/Archives");
    for date_folder in scan::child_dirs(&archives) {
        for archive in scan::child_dirs(&date_folder) {
            if archive.extension().and_then(|e| e.to_str()) != Some("xcarchive") {
                continue;
            }
            let size = scan::dir_size(&archive);
            if size == 0 {
                continue;
            }
            let name = archive.file_stem().unwrap_or_default().to_string_lossy();
            items.push(
                ScanItem::new(name, archive.to_string_lossy(), Some(archive.to_string_lossy().into_owned()), size)
                    .risky(),
            );
        }
    }

    // Available simulator devices — deleting wipes installed apps/state.
    for dev_sim in list_devices().into_iter().filter(|d| d.is_available) {
        if let Some(path) = &dev_sim.data_path {
            let size = scan::dir_size(Path::new(path));
            if size < 50_000_000 {
                continue; // ignore near-empty devices
            }
            items.push(
                ScanItem::new(
                    format!("Simulator — {} ({})", dev_sim.name, dev_sim.runtime_display()),
                    path.clone(),
                    Some(path.clone()),
                    size,
                )
                .risky(),
            );
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    ScanSection::new("irreplaceable", "Irreplaceable — check each one", items)
        .no_batch()
        .footnote("Archives hold dSYMs for crash reports and resubmission. For a live simulator device, prefer deleting it from Xcode or `xcrun simctl delete` — trashing the folder directly can wedge CoreSimulator until you do. Deleting these can't be undone by a rebuild.")
}

/// Runs `xcrun simctl delete unavailable`. Safe: only removes simulators whose
/// runtime is already gone.
pub fn delete_unavailable_simulators() -> Result<String, String> {
    match sh::run("xcrun", &["simctl", "delete", "unavailable"]) {
        Some(out) if out.success => Ok("Removed unavailable simulators.".into()),
        Some(out) => Err(if out.stderr.is_empty() { "simctl failed.".into() } else { out.stderr }),
        None => Err("xcrun not found — is Xcode installed?".into()),
    }
}

// MARK: simctl parsing

struct SimDevice {
    name: String,
    runtime: String,
    is_available: bool,
    data_path: Option<String>,
}

impl SimDevice {
    fn runtime_display(&self) -> String {
        // "com.apple.CoreSimulator.SimRuntime.iOS-17-2" -> "iOS 17 2"
        self.runtime
            .rsplit('.')
            .next()
            .unwrap_or(&self.runtime)
            .replace('-', " ")
    }
}

fn list_devices() -> Vec<SimDevice> {
    let out = match sh::run("xcrun", &["simctl", "list", "devices", "--json"]) {
        Some(o) if o.success => o,
        _ => return Vec::new(),
    };
    let root: serde_json::Value = match serde_json::from_str(&out.stdout) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    let mut devices = Vec::new();
    if let Some(map) = root.get("devices").and_then(|d| d.as_object()) {
        for (runtime, list) in map {
            if let Some(arr) = list.as_array() {
                for dev in arr {
                    let udid = dev.get("udid").and_then(|v| v.as_str()).unwrap_or("");
                    let name = dev.get("name").and_then(|v| v.as_str()).unwrap_or("Simulator");
                    let is_available = dev.get("isAvailable").and_then(|v| v.as_bool()).unwrap_or(true);
                    let data_path = dev
                        .get("dataPath")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .or_else(|| Some(device_folder(udid).to_string_lossy().into_owned()));
                    devices.push(SimDevice {
                        name: name.to_string(),
                        runtime: runtime.clone(),
                        is_available,
                        data_path,
                    });
                }
            }
        }
    }
    devices
}

fn device_folder(udid: &str) -> PathBuf {
    paths::developer().join("CoreSimulator/Devices").join(udid)
}

/// "com.example.MyApp-abcxyz" -> "MyApp".
fn friendly_derived_name(project: &Path) -> String {
    let raw = project.file_name().unwrap_or_default().to_string_lossy();
    match raw.rfind('-') {
        Some(idx) => raw[..idx].to_string(),
        None => raw.into_owned(),
    }
}
