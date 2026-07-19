# DevSpace

A free, native macOS storage cleaner **for developers**. It reclaims the space that generic cleaners ignore: Xcode/simulator bloat, `node_modules`, per-node-version npm globals, and Homebrew leftovers — and it tells you what's installed.

Built with **Tauri + React + TypeScript** (Rust backend). Ships as a tiny notarized app, not a subscription.

> **Safety first.** DevSpace never uses `sudo` and never permanently deletes. Everything it removes moves to the **macOS Trash** (recoverable), and every action shows a preview + size and requires explicit confirmation.

## Features

| Tab | What it does |
| --- | --- |
| **Xcode** | DerivedData, DeviceSupport, simulator caches, unavailable simulators (regenerable) — kept separate from Archives & live simulators (irreplaceable, never batch-deleted). Usually the biggest win. |
| **node_modules** | Pick a folder; recursively finds every `node_modules` (and optionally `dist`/`build`/`.venv`…), sorted by size. |
| **Toolchains** | Read-only inventory of Homebrew formulae/casks, node (nvm), pyenv, rbenv. |
| **npm Globals** | Global npm packages, grouped by the node version that owns them. |
| **Orphans** | Leftover `~/Library` folders from apps you deleted, plus Homebrew caches, superseded casks, and unused node versions. |

## Install (for teammates)

DevSpace is distributed through a **Homebrew cask tap** — the natural fit since we're all developers. See [DISTRIBUTION.md](DISTRIBUTION.md) for the one-time tap setup.

```bash
brew trust --cask gokulsgr/tap/devspace              # only if your Homebrew enforces tap trust
brew install --cask gokulsgr/tap/devspace            # first install
xattr -dr com.apple.quarantine /Applications/DevSpace.app  # unsigned app, run once
open -a DevSpace

brew upgrade --cask devspace                          # get the latest whenever a new feature ships
```

Apple Silicon only. Full deploy + release playbook: [DEPLOY.md](DEPLOY.md).

First launch: macOS will ask you to grant **Full Disk Access** (System Settings › Privacy & Security). This is required to scan `~/Library` and developer caches. DevSpace works partially without it.

## Develop

Prereqs: Node 20+, Rust 1.85+ (`rustup`), Xcode Command Line Tools.

```bash
npm install
npm run tauri dev      # hot-reloading dev app
npm run tauri build    # produces a .app + .dmg in src-tauri/target/release/bundle
cd src-tauri && cargo test   # Rust unit tests (path-guard + scanner)
```

## Architecture

```
src/                     React + TypeScript UI
  api.ts                 typed wrappers over every Rust command
  useScan.ts             generic scan/select/trash state (one hook, all tabs)
  components/            ScanScreen, ConfirmDialog, FullDiskAccessGate
  features/registry.tsx  the tab list — add a feature = one entry
src-tauri/src/           Rust backend
  guard.rs               protected-path denylist (the safety gate)
  trash_cmd.rs           the ONLY delete path — Trash, guarded, no sudo
  scan.rs / sh.rs        filesystem sizing + safe subprocess exec
  features/*.rs          one scanner per tab
```

Two choke points enforce safety: **`guard.rs`** (nothing outside allowed roots or inside protected paths is ever touched) and **`trash_cmd.rs`** (the only place that deletes, and it always goes to Trash).

## Adding a feature

See [ADDING-A-FEATURE.md](ADDING-A-FEATURE.md) — it's a ~4-step recipe covering the Rust command and the React tab.

## License

MIT — see [LICENSE](LICENSE).
