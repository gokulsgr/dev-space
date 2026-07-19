//! Disk-map (treemap) data, à la DaisyDisk / GrandPerspective. One recursive
//! scan builds a size tree of a chosen root; the UI renders it as a squarified
//! treemap with drill-down. To keep the payload bounded, entries below a size
//! threshold and beyond a per-directory cap are aggregated into a single
//! "smaller items" node (not individually actionable).

use crate::paths;
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeNode {
    pub name: String,
    /// Absolute path; empty for synthetic "smaller items" aggregates.
    pub path: String,
    pub size_bytes: i64,
    pub is_dir: bool,
    pub children: Vec<TreeNode>,
}

/// Max individually-listed children per directory; the rest are aggregated.
const CHILD_CAP: usize = 60;

pub fn build(root: Option<String>, min_bytes: i64) -> Option<TreeNode> {
    let root_path = match &root {
        Some(r) if !r.is_empty() => Path::new(r).to_path_buf(),
        _ => paths::home(),
    };
    if !root_path.is_dir() {
        return None;
    }
    Some(build_dir(&root_path, min_bytes.max(1)))
}

fn build_dir(dir: &Path, min_bytes: i64) -> TreeNode {
    let mut children: Vec<TreeNode> = Vec::new();
    let mut small_total: i64 = 0;
    let mut small_count: usize = 0;

    if let Ok(rd) = std::fs::read_dir(dir) {
        for entry in rd.filter_map(Result::ok) {
            let ft = match entry.file_type() {
                Ok(ft) => ft,
                Err(_) => continue,
            };
            if ft.is_symlink() {
                continue; // never follow symlinks (avoids cycles / double counting)
            }
            let path = entry.path();
            if ft.is_dir() {
                let node = build_dir(&path, min_bytes);
                if node.size_bytes >= min_bytes {
                    children.push(node);
                } else {
                    small_total += node.size_bytes;
                    small_count += 1;
                }
            } else if ft.is_file() {
                let size = entry.metadata().map(|m| m.len() as i64).unwrap_or(0);
                if size >= min_bytes {
                    children.push(TreeNode {
                        name: entry.file_name().to_string_lossy().into_owned(),
                        path: path.to_string_lossy().into_owned(),
                        size_bytes: size,
                        is_dir: false,
                        children: Vec::new(),
                    });
                } else {
                    small_total += size;
                    small_count += 1;
                }
            }
        }
    }

    children.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));

    // Cap the number of listed children; fold the tail into the aggregate.
    if children.len() > CHILD_CAP {
        let tail = children.split_off(CHILD_CAP);
        small_count += tail.len();
        small_total += tail.iter().map(|c| c.size_bytes).sum::<i64>();
    }

    if small_total > 0 {
        children.push(TreeNode {
            name: format!("… {small_count} smaller item(s)"),
            path: String::new(), // synthetic: not selectable / trashable
            size_bytes: small_total,
            is_dir: false,
            children: Vec::new(),
        });
    }

    let total: i64 = children.iter().map(|c| c.size_bytes).sum();
    TreeNode {
        name: dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| dir.to_string_lossy().into_owned()),
        path: dir.to_string_lossy().into_owned(),
        size_bytes: total,
        is_dir: true,
        children,
    }
}
