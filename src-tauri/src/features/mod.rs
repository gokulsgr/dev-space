//! Feature scanners. Each returns `Vec<ScanSection>` and is exposed as a
//! `#[tauri::command]` in `lib.rs`. To add a feature: create a module here,
//! declare it below, write its command in `lib.rs`, and add a tab in the React
//! `features` registry. See ADDING-A-FEATURE.md.

pub mod node_versions;
pub mod xcode;
pub mod node_modules;
pub mod toolchains;
pub mod npm_globals;
pub mod orphans;
pub mod storage;
pub mod system_junk;
pub mod downloads;
pub mod large_files;
pub mod trash_bins;
pub mod diskmap;
pub mod uninstaller;
pub mod apps_privacy;
pub mod startup;
