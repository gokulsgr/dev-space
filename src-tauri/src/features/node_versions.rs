//! nvm layout reader. nvm is a shell FUNCTION, not a binary — we read the
//! on-disk tree directly and never try to exec it. Shared by the toolchains,
//! npm-globals, and orphans features.

use crate::{paths, scan};
use std::path::PathBuf;

fn versions_dir() -> PathBuf {
    paths::nvm_dir().join("versions/node")
}

/// Installed node versions, e.g. ["v24.7.0", "v20.11.0"], newest-ish first.
pub fn installed() -> Vec<String> {
    let mut versions: Vec<String> = scan::child_dirs(&versions_dir())
        .iter()
        .filter_map(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
        .filter(|n| n.starts_with('v'))
        .collect();
    versions.sort();
    versions.reverse();
    versions
}

pub fn install_dir(version: &str) -> PathBuf {
    versions_dir().join(version)
}

pub fn global_modules_dir(version: &str) -> PathBuf {
    install_dir(version).join("lib/node_modules")
}

/// nvm's `default` alias target if it's a plain version (e.g. "v24.7.0").
pub fn default_alias() -> Option<String> {
    let alias_file = paths::nvm_dir().join("alias/default");
    let raw = std::fs::read_to_string(alias_file).ok()?;
    let trimmed = raw.trim().to_string();
    if trimmed.starts_with('v') {
        Some(trimmed)
    } else {
        None
    }
}
