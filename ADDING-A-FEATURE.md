# Adding a feature

DevSpace is built so a new cleanup tab is ~4 small steps. Everything flows
through the shared `ScanSection`/`ScanItem` types and the generic `ScanScreen`,
so you rarely write UI. This walks through adding a hypothetical **Docker**
cleanup tab.

The two things that make this easy:
- **One data shape.** Every scanner returns `Vec<ScanSection>`; each section has
  `ScanItem`s. The UI renders that generically.
- **Two safety choke points you don't touch.** Deleting always goes through
  `trash_cmd.rs` (Trash-only) and `guard.rs` (denylist). A new feature just
  produces items with a `path`; the existing trash flow handles the rest safely.

---

## 1. Write the Rust scanner

Create `src-tauri/src/features/docker.rs`:

```rust
use crate::models::{ScanItem, ScanSection};
use crate::{paths, scan};

pub fn scan_sections() -> Vec<ScanSection> {
    let dir = paths::home().join(".docker/…");     // whatever you're scanning
    let size = scan::dir_size(&dir);
    if size == 0 {
        return Vec::new();
    }
    let item = ScanItem::new(
        "Docker build cache",
        dir.to_string_lossy(),
        Some(dir.to_string_lossy().into_owned()),  // Some(path) => trashable
        size,
    );
    vec![ScanSection::new("docker", "Docker leftovers", vec![item])
        .footnote("Rebuilt on your next `docker build`.")]
}
```

Helpers available: `scan::dir_size`, `scan::child_dirs`, `scan::find_dirs_named`,
`sh::run("tool", &[..])` for CLI tools, `paths::*` for locations. Read-only —
never delete here.

Declare it in `src-tauri/src/features/mod.rs`:

```rust
pub mod docker;
```

## 2. Expose it as a command

In `src-tauri/src/lib.rs`, add the command and register it:

```rust
#[tauri::command]
async fn scan_docker() -> Vec<ScanSection> {
    blocking(features::docker::scan_sections).await
}
```

```rust
.invoke_handler(tauri::generate_handler![
    …,
    scan_docker,   // <- add here
])
```

## 3. Add the TypeScript wrapper

In `src/api.ts`:

```ts
scanDocker: () => invoke<ScanSection[]>("scan_docker"),
```

## 4. Register the tab

Add a screen (or reuse the pattern in `src/features/SimpleScreens.tsx`):

```tsx
export function DockerScreen() {
  const ctrl = useScan(useCallback(() => api.scanDocker(), []));
  return <ScanScreen ctrl={ctrl} title="Docker" subtitle="Reclaimable Docker storage." />;
}
```

Then append **one line** to `src/features/registry.tsx`:

```tsx
{ id: "docker", title: "Docker", icon: "🐳", render: () => <DockerScreen /> },
```

Done. The tab appears, scans on open, supports select + confirm + Trash, and is
covered by the same safety guarantees.

---

## Conventions

- **Read-only inventory** (no delete): set `.read_only()` on the section and give
  items `None` for `path`. See `toolchains.rs`.
- **Irreplaceable items** (warn, never batch): `.risky()` on the item and
  `.no_batch()` on the section. See `xcode.rs`.
- **A CLI action instead of a trash** (e.g. `simctl delete unavailable`): add a
  dedicated command returning `Result<String, String>` and wire an accessory
  button, like `XcodeScreen`.
- **Add a test** in the relevant `#[cfg(test)]` module when logic is non-trivial
  (parsing, pruning). Run `cargo test`.

## Shipping the update to teammates

Once merged, cut a release and teammates get it with `brew upgrade --cask devspace`.
See [DISTRIBUTION.md](DISTRIBUTION.md) for the release + cask-bump steps.
