//! Central safety gate: decides whether a path may be moved to Trash.
//!
//! Deny-by-default. A path must live under an allowed root (the user's home or
//! a small set of known dev-cache roots) AND must not fall inside any protected
//! location. Every trash operation passes through `evaluate` first.

use crate::paths;
use std::path::{Path, PathBuf};

pub enum Verdict {
    Allowed,
    Denied(String),
}

fn protected_prefixes() -> Vec<PathBuf> {
    let home = paths::home();
    vec![
        PathBuf::from("/System"),
        PathBuf::from("/Library"), // machine-wide Library (not ~/Library)
        PathBuf::from("/usr"),
        PathBuf::from("/bin"),
        PathBuf::from("/sbin"),
        PathBuf::from("/etc"),
        PathBuf::from("/var"),
        PathBuf::from("/private/etc"),
        PathBuf::from("/private/var/db"),
        PathBuf::from("/Applications"), // installed apps themselves
        home.join(".ssh"),
        home.join(".gnupg"),
        home.join(".config"),
        home.join(".aws"),
        home.join(".kube"),
        home.join("Documents"),
        home.join("Desktop"),
        home.join("Pictures"),
        home.join("Movies"),
        home.join("Music"),
    ]
}

fn allowed_roots() -> Vec<PathBuf> {
    let home = paths::home();
    vec![
        home,
        PathBuf::from("/opt/homebrew"),
        PathBuf::from("/usr/local/Homebrew"),
        PathBuf::from("/Library/Caches"), // shared caches only
    ]
}

/// True when `path` is `ancestor` or lives beneath it.
fn is_within(path: &Path, ancestor: &Path) -> bool {
    path == ancestor || path.starts_with(ancestor)
}

pub fn evaluate(path: &Path) -> Verdict {
    // We do NOT canonicalize (that would resolve away a symlink and could let a
    // link inside an allowed root point outside it). Instead we reject any path
    // containing `..` and compare the literal, home-anchored path.
    if path.components().any(|c| c.as_os_str() == "..") {
        return Verdict::Denied("Path contains '..' and was rejected.".into());
    }

    let home = paths::home();
    if path == Path::new("/") || path == home.as_path() {
        return Verdict::Denied("Refusing to trash a top-level directory.".into());
    }

    // Uninstaller carve-out: a `.app` bundle sitting directly in an Applications
    // folder may be trashed (recoverable), even though /Applications itself is
    // otherwise protected. Only whole `.app` bundles qualify — never their
    // internals or the Applications directory itself.
    if is_app_bundle_in_applications(path) {
        return Verdict::Allowed;
    }

    if !allowed_roots().iter().any(|root| is_within(path, root)) {
        return Verdict::Denied("Path is outside DevSpace's allowed scan roots.".into());
    }

    for prefix in protected_prefixes() {
        if is_within(path, &prefix) {
            return Verdict::Denied(format!("Protected location: {}", prefix.display()));
        }
    }

    Verdict::Allowed
}

/// Convenience predicate — primarily exercised by the unit tests.
#[cfg_attr(not(test), allow(dead_code))]
/// True only for a `Foo.app` directly inside a recognized Applications folder.
fn is_app_bundle_in_applications(path: &Path) -> bool {
    if path.extension().and_then(|e| e.to_str()) != Some("app") {
        return false;
    }
    let parent = match path.parent() {
        Some(p) => p,
        None => return false,
    };
    let app_dirs = [
        PathBuf::from("/Applications"),
        PathBuf::from("/Applications/Utilities"),
        paths::home().join("Applications"),
    ];
    app_dirs.iter().any(|d| parent == d.as_path())
}

pub fn is_allowed(path: &Path) -> bool {
    matches!(evaluate(path), Verdict::Allowed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn home() -> PathBuf {
        paths::home()
    }

    #[test]
    fn protected_paths_denied() {
        for p in [
            PathBuf::from("/System/Library"),
            PathBuf::from("/usr/bin"),
            home().join(".ssh"),
            home().join(".ssh/id_rsa"),
            home().join("Documents/notes"),
        ] {
            assert!(!is_allowed(&p), "{} must be denied", p.display());
        }
    }

    #[test]
    fn top_level_roots_denied() {
        assert!(!is_allowed(Path::new("/")));
        assert!(!is_allowed(&home()));
    }

    #[test]
    fn outside_allowed_roots_denied() {
        assert!(!is_allowed(Path::new("/Volumes/External/stuff")));
    }

    #[test]
    fn dotdot_denied() {
        assert!(!is_allowed(&home().join("Library/../.ssh")));
    }

    #[test]
    fn app_bundles_in_applications_allowed_but_not_internals() {
        assert!(is_allowed(Path::new("/Applications/Slack.app")));
        assert!(is_allowed(Path::new("/Applications/Utilities/Foo.app")));
        // Not the internals, not the directory, not a non-.app.
        assert!(!is_allowed(Path::new("/Applications/Slack.app/Contents/MacOS/Slack")));
        assert!(!is_allowed(Path::new("/Applications")));
        assert!(!is_allowed(Path::new("/Applications/notanapp")));
    }

    #[test]
    fn dev_caches_allowed() {
        for p in [
            home().join("Library/Developer/Xcode/DerivedData/MyApp-abc"),
            home().join(".nvm/versions/node/v20.0.0"),
            home().join("Library/Caches/Homebrew"),
            PathBuf::from("/opt/homebrew/Caskroom/foo/1.0"),
        ] {
            assert!(is_allowed(&p), "{} must be allowed", p.display());
        }
    }
}
