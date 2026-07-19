//! ~/Downloads housekeeping: everything in the folder, largest first, with
//! installers (.dmg/.pkg/.zip) flagged since those are usually safe to reclaim
//! after use. Trash-only.

use crate::models::{ScanItem, ScanSection};
use crate::{fmt, paths, scan};

const INSTALLER_EXTS: &[&str] = &["dmg", "pkg", "iso"];

pub fn scan_sections() -> Vec<ScanSection> {
    let dir = paths::downloads();
    let items: Vec<ScanItem> = scan::child_entries(&dir)
        .into_iter()
        .filter(|e| e.size > 0)
        .map(|e| {
            let name = e.path.file_name().unwrap_or_default().to_string_lossy().into_owned();
            let ext = e.path.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
            let is_installer = INSTALLER_EXTS.contains(&ext.as_str());
            let age = fmt::age_string(e.modified);
            let mut tag = age;
            if is_installer {
                tag = if tag.is_empty() { "installer".into() } else { format!("installer · {tag}") };
            }
            let subtitle = if tag.is_empty() {
                e.path.to_string_lossy().into_owned()
            } else {
                format!("{tag} · {}", e.path.to_string_lossy())
            };
            ScanItem::new(name, subtitle, Some(e.path.to_string_lossy().into_owned()), e.size)
        })
        .collect();

    if items.is_empty() {
        return Vec::new();
    }
    vec![ScanSection::new("downloads", format!("Downloads ({})", items.len()), items)
        .footnote("Everything in ~/Downloads, largest first. Installers (.dmg/.pkg) are usually safe to remove after installing.")]
}
