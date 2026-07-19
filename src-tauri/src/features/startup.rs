//! Startup items: per-user LaunchAgents. These `.plist` files run programs at
//! login; removing one (to Trash) stops it starting up. We only touch the
//! user's own ~/Library/LaunchAgents — never the system /Library ones (which
//! PathGuard protects and which need sudo anyway).

use crate::models::{ScanItem, ScanSection};
use crate::{paths, scan, sh};

pub fn scan_sections() -> Vec<ScanSection> {
    let dir = paths::library().join("LaunchAgents");
    let mut items = Vec::new();

    if let Ok(rd) = std::fs::read_dir(&dir) {
        for entry in rd.filter_map(Result::ok) {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) != Some("plist") {
                continue;
            }
            let label = plist_value(&p, "Label")
                .unwrap_or_else(|| p.file_stem().unwrap_or_default().to_string_lossy().into_owned());
            let program = plist_value(&p, "Program")
                .or_else(|| plist_first_program_arg(&p))
                .unwrap_or_default();
            let subtitle = if program.is_empty() {
                p.to_string_lossy().into_owned()
            } else {
                format!("{program}")
            };
            items.push(ScanItem::new(label, subtitle, Some(p.to_string_lossy().into_owned()), scan::dir_size(&p)));
        }
    }

    items.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    if items.is_empty() {
        return Vec::new();
    }
    vec![ScanSection::new("launch-agents", format!("Login launch agents ({})", items.len()), items)
        .footnote("Programs that start at login (~/Library/LaunchAgents). Moving one to Trash stops it running at next login. If unsure, leave it.")]
}

fn plist_value(plist: &std::path::Path, key: &str) -> Option<String> {
    let out = sh::run("defaults", &["read", &plist.with_extension("").to_string_lossy(), key])?;
    if !out.success {
        return None;
    }
    let v = out.stdout.trim().to_string();
    (!v.is_empty()).then_some(v)
}

/// Some agents use ProgramArguments (an array) instead of Program.
fn plist_first_program_arg(plist: &std::path::Path) -> Option<String> {
    let out = sh::run("defaults", &["read", &plist.with_extension("").to_string_lossy(), "ProgramArguments"])?;
    if !out.success {
        return None;
    }
    // Output is a paren-wrapped list; grab the first quoted entry.
    out.stdout
        .lines()
        .find_map(|l| {
            let t = l.trim().trim_end_matches(',');
            let t = t.trim_matches('"');
            if !t.is_empty() && t != "(" && t != ")" {
                Some(t.to_string())
            } else {
                None
            }
        })
}
