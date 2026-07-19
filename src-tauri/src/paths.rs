//! Home / Library path helpers, centralized so every scanner resolves
//! locations the same way.

use std::path::PathBuf;

pub fn home() -> PathBuf {
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"))
}

pub fn library() -> PathBuf {
    home().join("Library")
}

pub fn developer() -> PathBuf {
    library().join("Developer")
}

/// nvm root. nvm is a SHELL FUNCTION, not a binary — never exec it; read this
/// directory tree directly.
pub fn nvm_dir() -> PathBuf {
    if let Ok(env) = std::env::var("NVM_DIR") {
        if !env.is_empty() {
            return PathBuf::from(env);
        }
    }
    home().join(".nvm")
}

pub fn downloads() -> PathBuf {
    home().join("Downloads")
}

/// The user's main Trash folder.
pub fn trash() -> PathBuf {
    home().join(".Trash")
}

/// `/opt/homebrew` on Apple Silicon, `/usr/local` on Intel.
pub fn homebrew_prefix() -> PathBuf {
    let apple_silicon = PathBuf::from("/opt/homebrew");
    if apple_silicon.exists() {
        apple_silicon
    } else {
        PathBuf::from("/usr/local")
    }
}
