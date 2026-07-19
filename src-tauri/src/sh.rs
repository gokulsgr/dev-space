//! The single choke point for launching external tools (brew, npm, xcrun).
//!
//! Commands are launched with an explicit argument vector via
//! `std::process::Command` — there is NO shell interpretation, so values can
//! never be reinterpreted as shell syntax (no injection surface). Executables
//! are resolved from a known-locations list rather than a trusted `$PATH`.

use std::path::PathBuf;
use std::process::Command;

const SEARCH_DIRS: &[&str] = &["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];

pub struct Output {
    pub stdout: String,
    pub stderr: String,
    pub success: bool,
}

fn resolve(tool: &str) -> Option<PathBuf> {
    if tool.starts_with('/') {
        return Some(PathBuf::from(tool));
    }
    for dir in SEARCH_DIRS {
        let candidate = PathBuf::from(dir).join(tool);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

/// Runs `tool args...` and captures output. Returns None if the tool isn't
/// installed (callers treat that as "feature unavailable", not an error).
pub fn run(tool: &str, args: &[&str]) -> Option<Output> {
    let exe = resolve(tool)?;
    let out = Command::new(exe).args(args).output().ok()?;
    Some(Output {
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
        success: out.status.success(),
    })
}
