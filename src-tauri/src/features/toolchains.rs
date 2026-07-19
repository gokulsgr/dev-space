//! Read-only inventory of installed developer toolchains: Homebrew formulae &
//! casks, node versions, and other version-managed runtimes. Non-selectable —
//! this tab is for orientation, not deletion.

use super::node_versions;
use crate::models::{ScanItem, ScanSection};
use crate::{paths, scan, sh};

pub fn scan_sections() -> Vec<ScanSection> {
    let mut sections = Vec::new();
    sections.extend(brew_sections());
    if let Some(node) = node_section() {
        sections.push(node);
    }
    sections.extend(shim_sections());
    sections.retain(|s| !s.items.is_empty());
    sections
}

fn brew_lines(args: &[&str]) -> Option<Vec<String>> {
    let out = sh::run("brew", args)?;
    if !out.success {
        return None;
    }
    Some(
        out.stdout
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect(),
    )
}

fn brew_sections() -> Vec<ScanSection> {
    let mut out = Vec::new();

    if let Some(formulae) = brew_lines(&["list", "--formula", "--versions"]) {
        let items: Vec<ScanItem> = formulae
            .iter()
            .map(|line| {
                let mut parts = line.splitn(2, ' ');
                let name = parts.next().unwrap_or(line).to_string();
                let ver = parts.next().unwrap_or("").to_string();
                ScanItem::new(name, ver, None, 0)
            })
            .collect();
        out.push(
            ScanSection::new("brew-formula", format!("Homebrew formulae ({})", items.len()), items).read_only(),
        );
    }

    if let Some(casks) = brew_lines(&["list", "--cask"]) {
        let items: Vec<ScanItem> = casks.iter().map(|c| ScanItem::new(c.clone(), "cask", None, 0)).collect();
        out.push(ScanSection::new("brew-cask", format!("Homebrew casks ({})", items.len()), items).read_only());
    }

    out
}

fn node_section() -> Option<ScanSection> {
    let versions = node_versions::installed();
    if versions.is_empty() {
        return None;
    }
    let default = node_versions::default_alias();
    let items: Vec<ScanItem> = versions
        .iter()
        .map(|v| {
            let dir = node_versions::install_dir(v);
            let label = if Some(v) == default.as_ref() {
                format!("{v}  (default)")
            } else {
                v.clone()
            };
            ScanItem::new(label, dir.to_string_lossy(), None, scan::dir_size(&dir))
        })
        .collect();
    Some(
        ScanSection::new("node", format!("Node versions via nvm ({})", items.len()), items)
            .footnote(format!(
                "Managed at {}. Prune unused versions from the Orphans tab.",
                paths::nvm_dir().display()
            ))
            .read_only(),
    )
}

fn shim_sections() -> Vec<ScanSection> {
    let mut out = Vec::new();
    for (name, subpath) in [("pyenv", ".pyenv/versions"), ("rbenv", ".rbenv/versions")] {
        let dir = paths::home().join(subpath);
        let versions = scan::child_dirs(&dir);
        if versions.is_empty() {
            continue;
        }
        let items: Vec<ScanItem> = versions
            .iter()
            .map(|v| {
                ScanItem::new(
                    v.file_name().unwrap_or_default().to_string_lossy(),
                    v.to_string_lossy(),
                    None,
                    scan::dir_size(v),
                )
            })
            .collect();
        out.push(ScanSection::new(name, format!("{name} versions ({})", items.len()), items).read_only());
    }
    out
}
