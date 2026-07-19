//! Read-only filesystem sizing and directory discovery.

use std::path::{Path, PathBuf};
use walkdir::WalkDir;

/// Total size in bytes of every regular file under `path`. Symlinks are not
/// followed (avoids escaping the tree). Missing paths return 0 rather than
/// erroring, so callers can size many candidates without special-casing.
pub fn dir_size(path: &Path) -> i64 {
    if !path.exists() {
        return 0;
    }
    if path.is_file() {
        return path.metadata().map(|m| m.len() as i64).unwrap_or(0);
    }
    let mut total: i64 = 0;
    for entry in WalkDir::new(path).follow_links(false).into_iter().filter_map(Result::ok) {
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                total += meta.len() as i64;
            }
        }
    }
    total
}

/// Immediate child directories (one level), sorted by name.
pub fn child_dirs(path: &Path) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = match std::fs::read_dir(path) {
        Ok(rd) => rd
            .filter_map(Result::ok)
            .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
            .map(|e| e.path())
            .collect(),
        Err(_) => Vec::new(),
    };
    dirs.sort();
    dirs
}

/// Whether a directory can actually be opened for reading. Returns false when
/// the OS denies access (e.g. a TCC-protected location like ~/.Trash without
/// Full Disk Access) — lets scanners tell "empty" apart from "blocked".
pub fn is_readable_dir(path: &Path) -> bool {
    std::fs::read_dir(path).is_ok()
}

/// Immediate children (files AND directories), each with its total size and
/// modification time. Used by Downloads and Trash-bin style listings.
pub fn child_entries(path: &Path) -> Vec<Entry> {
    let rd = match std::fs::read_dir(path) {
        Ok(rd) => rd,
        Err(_) => return Vec::new(),
    };
    let mut entries: Vec<Entry> = rd
        .filter_map(Result::ok)
        .map(|e| {
            let p = e.path();
            let is_dir = e.file_type().map(|t| t.is_dir()).unwrap_or(false);
            Entry {
                size: dir_size(&p),
                modified: modified_secs(&p),
                is_dir,
                path: p,
            }
        })
        .collect();
    entries.sort_by(|a, b| b.size.cmp(&a.size));
    entries
}

pub struct Entry {
    pub path: PathBuf,
    pub size: i64,
    pub modified: Option<u64>,
    pub is_dir: bool,
}

/// Recursively find individual files larger than `min_bytes` under `root`,
/// skipping directories that only hold regenerable junk (we surface those in
/// their own tabs). Returns (path, size, modified_secs), largest first.
pub fn find_large_files(root: &Path, min_bytes: i64) -> Vec<Entry> {
    const SKIP_DIRS: &[&str] = &[".git", "node_modules", ".Trash"];
    let mut out: Vec<Entry> = Vec::new();
    let mut it = WalkDir::new(root).follow_links(false).into_iter();
    while let Some(entry) = it.next() {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        if entry.file_type().is_dir() {
            let name = entry.file_name().to_string_lossy();
            if SKIP_DIRS.iter().any(|s| *s == name) {
                it.skip_current_dir();
            }
            continue;
        }
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                let size = meta.len() as i64;
                if size >= min_bytes {
                    out.push(Entry {
                        path: entry.path().to_path_buf(),
                        size,
                        modified: meta.modified().ok().and_then(system_time_secs),
                        is_dir: false,
                    });
                }
            }
        }
    }
    out.sort_by(|a, b| b.size.cmp(&a.size));
    out
}

pub fn modified_secs(path: &Path) -> Option<u64> {
    std::fs::metadata(path).and_then(|m| m.modified()).ok().and_then(system_time_secs)
}

fn system_time_secs(t: std::time::SystemTime) -> Option<u64> {
    t.duration_since(std::time::UNIX_EPOCH).ok().map(|d| d.as_secs())
}

/// Recursively find directories whose name is in `names`, pruning: once matched
/// we don't descend into it (a project's nested node_modules aren't relisted).
/// `.git` is always pruned since walking it is pure waste.
pub fn find_dirs_named(root: &Path, names: &[&str]) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let mut it = WalkDir::new(root).follow_links(false).into_iter();
    while let Some(entry) = it.next() {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        if !entry.file_type().is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy();
        if name == ".git" {
            it.skip_current_dir();
            continue;
        }
        if names.iter().any(|n| *n == name) {
            found.push(entry.path().to_path_buf());
            it.skip_current_dir();
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn finds_and_prunes_nested_node_modules() {
        let tmp = std::env::temp_dir().join(format!("devspace-scan-{}", uuid::Uuid::new_v4()));
        let outer = tmp.join("proj/node_modules");
        let nested = outer.join("dep/node_modules");
        fs::create_dir_all(&nested).unwrap();
        fs::write(outer.join("a.txt"), "x").unwrap();

        let found = find_dirs_named(&tmp, &["node_modules"]);
        // Only the outer node_modules is reported; the nested one is pruned.
        assert_eq!(found.len(), 1, "found: {found:?}");
        assert!(found[0].ends_with("proj/node_modules"));

        fs::remove_dir_all(&tmp).ok();
    }

    #[test]
    fn dir_size_sums_files() {
        let tmp = std::env::temp_dir().join(format!("devspace-size-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        fs::write(tmp.join("a"), vec![0u8; 100]).unwrap();
        fs::write(tmp.join("b"), vec![0u8; 200]).unwrap();
        assert_eq!(dir_size(&tmp), 300);
        fs::remove_dir_all(&tmp).ok();
    }
}
