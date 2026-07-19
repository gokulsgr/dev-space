//! App-data & privacy cleaners: browser caches, Mail downloads, and Photos
//! library caches. All user-space, all Trash-only. These read TCC-protected
//! locations, so the UI marks the tab as needing Full Disk Access.

use crate::models::{ScanItem, ScanSection};
use crate::{fmt, paths, scan};
use std::path::Path;

pub fn scan_sections() -> Vec<ScanSection> {
    let mut sections = vec![browser_caches(), mail_downloads(), photo_caches()];
    sections.retain(|s| !s.items.is_empty());
    sections
}

fn item(path: &Path, label: Option<String>) -> Option<ScanItem> {
    let size = scan::dir_size(path);
    if size == 0 {
        return None;
    }
    let name = label.unwrap_or_else(|| path.file_name().unwrap_or_default().to_string_lossy().into_owned());
    let age = fmt::age_string(scan::modified_secs(path));
    let subtitle = if age.is_empty() {
        path.to_string_lossy().into_owned()
    } else {
        format!("{age} · {}", path.to_string_lossy())
    };
    Some(ScanItem::new(name, subtitle, Some(path.to_string_lossy().into_owned()), size))
}

fn browser_caches() -> ScanSection {
    let lib = paths::library();
    // (label, relative cache path)
    let candidates: [(&str, &str); 7] = [
        ("Safari", "Caches/com.apple.Safari"),
        ("Google Chrome", "Caches/Google/Chrome"),
        ("Firefox", "Caches/Firefox"),
        ("Arc", "Caches/company.thebrowser.Browser"),
        ("Brave", "Caches/BraveSoftware"),
        ("Microsoft Edge", "Caches/Microsoft Edge"),
        ("Chrome App Cache", "Application Support/Google/Chrome/Default/Application Cache"),
    ];
    let items: Vec<ScanItem> = candidates
        .iter()
        .filter_map(|(label, rel)| item(&lib.join(rel), Some((*label).to_string())))
        .collect();
    ScanSection::new("browser-caches", format!("Browser caches ({})", items.len()), items)
        .footnote("Cached web data for your browsers. Safe to clear — browsers refill it; you won't be logged out.")
}

fn mail_downloads() -> ScanSection {
    let home = paths::home();
    let candidates = [
        "Library/Containers/com.apple.mail/Data/Library/Mail Downloads",
        "Library/Mail Downloads",
    ];
    let items: Vec<ScanItem> = candidates
        .iter()
        .filter_map(|rel| item(&home.join(rel), Some("Mail Downloads".into())))
        .collect();
    ScanSection::new("mail", format!("Mail downloads ({})", items.len()), items)
        .footnote("Attachments Mail saved locally. Removing them doesn't delete the emails.")
}

fn photo_caches() -> ScanSection {
    let mut items = Vec::new();
    // Photos library caches live inside the .photoslibrary bundle.
    let pictures = paths::home().join("Pictures");
    for lib in scan::child_dirs(&pictures) {
        if lib.extension().and_then(|e| e.to_str()) != Some("photoslibrary") {
            continue;
        }
        for rel in ["resources/caches", "resources/derivatives/masters"] {
            if let Some(it) = item(&lib.join(rel), Some(format!("{} — {}", lib.file_stem().unwrap_or_default().to_string_lossy(), rel))) {
                items.push(it);
            }
        }
    }
    ScanSection::new("photos", format!("Photos caches ({})", items.len()), items)
        .footnote("Regenerable Photos caches/derivatives. Your original photos are untouched; Photos rebuilds these.")
}
