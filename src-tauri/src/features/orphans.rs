//! Orphans & leftovers, split into:
//!  - App leftovers: ~/Library folders named like a deleted app's bundle ID.
//!  - Dev-package orphans: Homebrew caches, superseded casks, unused node
//!    versions (all trashable), plus read-only `brew autoremove` guidance.
//!
//! Deliberately conservative — matching can't be perfect, so everything is
//! recoverable from Trash and the UI warns the user to review each item.

use super::node_versions;
use crate::models::{ScanItem, ScanSection};
use crate::{paths, scan, sh};
use std::collections::HashSet;
use std::path::Path;

pub fn scan_sections() -> Vec<ScanSection> {
    let mut sections = vec![app_leftovers(&installed_bundle_ids())];
    sections.extend(dev_package_orphans());
    sections.retain(|s| !s.items.is_empty());
    sections
}

// MARK: installed apps

fn installed_bundle_ids() -> HashSet<String> {
    let mut ids = HashSet::new();
    let roots = [
        "/Applications".to_string(),
        "/Applications/Utilities".to_string(),
        "/System/Applications".to_string(),
        paths::home().join("Applications").to_string_lossy().into_owned(),
    ];
    for root in roots {
        let rd = match std::fs::read_dir(&root) {
            Ok(r) => r,
            Err(_) => continue,
        };
        for entry in rd.filter_map(Result::ok) {
            let name = entry.file_name().to_string_lossy().into_owned();
            if !name.ends_with(".app") {
                continue;
            }
            let plist = entry.path().join("Contents/Info.plist");
            if let Some(id) = bundle_id_from_plist(&plist) {
                ids.insert(id.to_lowercase());
            }
        }
    }
    ids
}

/// Reads CFBundleIdentifier from an Info.plist via `defaults` (handles both
/// binary and XML plists without a plist parser dependency).
fn bundle_id_from_plist(plist: &Path) -> Option<String> {
    // `defaults read <path-without-extension> CFBundleIdentifier`
    let path_no_ext = plist.with_extension("");
    let out = sh::run("defaults", &["read", &path_no_ext.to_string_lossy(), "CFBundleIdentifier"])?;
    if !out.success {
        return None;
    }
    let id = out.stdout.trim().to_string();
    if id.is_empty() {
        None
    } else {
        Some(id)
    }
}

// MARK: app leftovers

const LIBRARY_SCAN_DIRS: &[&str] = &[
    "Library/Application Support",
    "Library/Caches",
    "Library/Preferences",
    "Library/Logs",
    "Library/Containers",
    "Library/HTTPStorages",
    "Library/Saved Application State",
    "Library/WebKit",
];

const SAFE_PREFIXES: &[&str] = &[
    "com.apple.", "apple.", "group.com.apple.", "systemgroup.", "group.", "loginwindow", "mobilemeaccounts",
];

fn app_leftovers(installed: &HashSet<String>) -> ScanSection {
    let mut items = Vec::new();
    let home = paths::home();

    for sub in LIBRARY_SCAN_DIRS {
        let dir = home.join(sub);
        for entry in scan::child_dirs(&dir) {
            let raw = entry.file_name().unwrap_or_default().to_string_lossy().into_owned();
            let candidate = normalize_bundle_id(&raw);
            if !looks_like_bundle_id(&candidate) || is_safe(&candidate) {
                continue;
            }
            let lower = candidate.to_lowercase();
            if installed.contains(&lower) {
                continue;
            }
            // Skip helper/XPC bundles of an installed app (prefix either way).
            if installed
                .iter()
                .any(|id| lower.starts_with(&format!("{id}.")) || id.starts_with(&format!("{lower}.")))
            {
                continue;
            }
            items.push(ScanItem::new(
                candidate,
                entry.to_string_lossy(),
                Some(entry.to_string_lossy().into_owned()),
                scan::dir_size(&entry),
            ));
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    ScanSection::new(
        "app-leftovers",
        format!("App leftovers — no matching installed app ({})", items.len()),
        items,
    )
    .footnote("Folders named like a deleted app's bundle ID. Conservative matching still can't be perfect — review each before trashing. Everything is recoverable from Trash.")
}

fn normalize_bundle_id(name: &str) -> String {
    let mut n = name.to_string();
    for suffix in [".savedState", ".binarycookies"] {
        if let Some(stripped) = n.strip_suffix(suffix) {
            n = stripped.to_string();
        }
    }
    n
}

fn looks_like_bundle_id(name: &str) -> bool {
    let dots = name.chars().filter(|c| *c == '.').count();
    dots >= 2 && !name.contains(' ') && !name.contains('/') && !name.ends_with(".plist")
}

fn is_safe(id: &str) -> bool {
    let lower = id.to_lowercase();
    SAFE_PREFIXES.iter().any(|p| lower.starts_with(p))
}

// MARK: dev-package orphans

fn dev_package_orphans() -> Vec<ScanSection> {
    let mut out = vec![homebrew_leftovers(), unused_node_versions()];
    if let Some(autoremove) = autoremove_hints() {
        out.push(autoremove);
    }
    out.retain(|s| !s.items.is_empty());
    out
}

fn homebrew_leftovers() -> ScanSection {
    let mut items = Vec::new();

    let brew_cache = paths::home().join("Library/Caches/Homebrew");
    let cache_size = scan::dir_size(&brew_cache);
    if cache_size > 0 {
        items.push(ScanItem::new(
            "Homebrew download cache",
            brew_cache.to_string_lossy(),
            Some(brew_cache.to_string_lossy().into_owned()),
            cache_size,
        ));
    }

    // Superseded Caskroom versions: keep the newest, flag the rest.
    let caskroom = paths::homebrew_prefix().join("Caskroom");
    for cask in scan::child_dirs(&caskroom) {
        let mut versions = scan::child_dirs(&cask);
        if versions.len() <= 1 {
            continue;
        }
        // Newest by modified time first.
        versions.sort_by_key(|v| {
            std::fs::metadata(v).and_then(|m| m.modified()).ok()
        });
        versions.reverse();
        for old in versions.iter().skip(1) {
            let size = scan::dir_size(old);
            if size == 0 {
                continue;
            }
            let cask_name = cask.file_name().unwrap_or_default().to_string_lossy();
            let ver = old.file_name().unwrap_or_default().to_string_lossy();
            items.push(ScanItem::new(
                format!("{cask_name} — old version {ver}"),
                old.to_string_lossy(),
                Some(old.to_string_lossy().into_owned()),
                size,
            ));
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    ScanSection::new("brew-leftovers", format!("Homebrew leftovers ({})", items.len()), items)
        .footnote("Download cache and superseded cask versions. Brew re-fetches anything it needs.")
}

fn unused_node_versions() -> ScanSection {
    let default = node_versions::default_alias();
    let mut items = Vec::new();
    for version in node_versions::installed() {
        if Some(&version) == default.as_ref() {
            continue; // never touch the default
        }
        let globals: Vec<_> = scan::child_dirs(&node_versions::global_modules_dir(&version))
            .into_iter()
            .filter(|p| {
                let n = p.file_name().unwrap_or_default().to_string_lossy().into_owned();
                n != "npm" && n != "corepack" && n != ".bin"
            })
            .collect();
        if !globals.is_empty() {
            continue; // only versions with no user globals
        }
        let dir = node_versions::install_dir(&version);
        items.push(ScanItem::new(
            format!("node {version} — no global packages"),
            dir.to_string_lossy(),
            Some(dir.to_string_lossy().into_owned()),
            scan::dir_size(&dir),
        ));
    }
    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    ScanSection::new("node-unused", format!("Unused node versions ({})", items.len()), items)
        .footnote("nvm versions with no global packages and not your default. Reinstall anytime with `nvm install <version>`.")
}

fn autoremove_hints() -> Option<ScanSection> {
    let out = sh::run("brew", &["autoremove", "--dry-run"])?;
    if !out.success {
        return None;
    }
    let names: Vec<String> = out
        .stdout
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty() && !l.to_lowercase().contains("would remove") && !l.starts_with("==>"))
        .collect();
    if names.is_empty() {
        return None;
    }
    let items: Vec<ScanItem> = names
        .iter()
        .map(|n| ScanItem::new(n.clone(), "run `brew autoremove` to remove", None, 0))
        .collect();
    Some(
        ScanSection::new("brew-autoremove", format!("Unused brew dependencies ({})", items.len()), items)
            .read_only()
            .footnote("Installed as dependencies and nothing needs them now. Remove with `brew autoremove` in Terminal."),
    )
}
