//! Trash bins: the main ~/.Trash plus per-volume trashes. Unlike every other
//! feature, emptying the Trash is PERMANENT (that's what "empty" means) — so
//! the UI labels it clearly and it has its own confirm copy. Emptying is still
//! tightly guarded: only recognized trash locations can be targeted.

use crate::models::{ScanItem, ScanSection, TrashOutcome};
use crate::{paths, scan};
use std::path::{Path, PathBuf};

pub fn scan_sections() -> Vec<ScanSection> {
    let mut items = Vec::new();

    // Main user Trash. ~/.Trash is TCC-protected: without Full Disk Access the
    // read is DENIED, which must not be confused with an empty Trash. We always
    // surface the Main Trash row so the tab never falsely says "Nothing found".
    let main = paths::trash();
    let readable = scan::is_readable_dir(&main);
    let main_size = if readable { scan::dir_size(&main) } else { 0 };
    let subtitle = if readable {
        main.to_string_lossy().into_owned()
    } else {
        "Needs Full Disk Access — grant it to see and empty the Trash".to_string()
    };
    let mut main_item = ScanItem::new(
        "Main Trash",
        subtitle,
        Some(main.to_string_lossy().into_owned()),
        main_size,
    );
    if !readable {
        main_item = main_item.risky(); // flags it with a warning marker in the UI
    }
    items.push(main_item);

    // Per-volume trashes: /Volumes/<name>/.Trashes/<uid>. These are only shown
    // when they hold something (a 0-byte per-volume trash is just noise).
    for volume in scan::child_dirs(Path::new("/Volumes")) {
        let vol_trash = volume.join(".Trashes");
        for uid_dir in scan::child_dirs(&vol_trash) {
            let size = scan::dir_size(&uid_dir);
            if size == 0 {
                continue;
            }
            let vol_name = volume.file_name().unwrap_or_default().to_string_lossy();
            items.push(ScanItem::new(
                format!("Trash on {vol_name}"),
                uid_dir.to_string_lossy(),
                Some(uid_dir.to_string_lossy().into_owned()),
                size,
            ));
        }
    }

    // Note: the Main Trash row is intentionally kept even at 0 bytes.
    vec![ScanSection::new("trash", format!("Trash bins ({})", items.len()), items)
        .footnote("⚠️ Emptying the Trash is PERMANENT — items here are already deleted and cannot be recovered afterwards.")]
}

/// True if `path` is a location we're willing to empty: the user's ~/.Trash or
/// a `/Volumes/<x>/.Trashes/<uid>` directory. Anything else is refused.
fn is_trash_location(path: &Path) -> bool {
    if path == paths::trash() {
        return true;
    }
    let s = path.to_string_lossy();
    if path.components().any(|c| c.as_os_str() == "..") {
        return false;
    }
    s.starts_with("/Volumes/") && s.contains("/.Trashes/")
}

/// Permanently removes the CONTENTS of each given trash location (not the
/// folder itself). Returns per-item outcomes so the UI can report failures.
pub fn empty(paths: Vec<PathBuf>) -> Vec<TrashOutcome> {
    paths
        .into_iter()
        .map(|p| {
            let id = p.to_string_lossy().into_owned();
            if !is_trash_location(&p) {
                return TrashOutcome { id, succeeded: false, error: Some("Not a recognized Trash location.".into()) };
            }
            match empty_dir_contents(&p) {
                Ok(()) => TrashOutcome { id, succeeded: true, error: None },
                Err(e) => TrashOutcome { id, succeeded: false, error: Some(e) },
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_real_trash_locations_accepted() {
        assert!(is_trash_location(&paths::trash()));
        assert!(is_trash_location(Path::new("/Volumes/USB/.Trashes/501")));
    }

    #[test]
    fn non_trash_paths_refused() {
        for p in [
            "/Users/somebody/Documents",
            "/System",
            "/Volumes/USB/Projects",          // volume path but not a .Trashes
            "/Volumes/USB/.Trashes/../secret", // .. escape attempt
        ] {
            assert!(!is_trash_location(Path::new(p)), "{p} must be refused");
        }
    }
}

fn empty_dir_contents(dir: &Path) -> Result<(), String> {
    let rd = std::fs::read_dir(dir).map_err(|e| e.to_string())?;
    let mut first_err: Option<String> = None;
    for entry in rd.filter_map(Result::ok) {
        let p = entry.path();
        let res = if entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            std::fs::remove_dir_all(&p)
        } else {
            std::fs::remove_file(&p)
        };
        if let Err(e) = res {
            first_err.get_or_insert(format!("{}: {e}", p.display()));
        }
    }
    match first_err {
        Some(e) => Err(e),
        None => Ok(()),
    }
}
