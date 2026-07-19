# DevSpace — build journal

A running record of how DevSpace was built, the decisions behind it, and the
current state. Purpose: institutional memory — pick this up in a new session and
know exactly where things stand and why.

- **Repo:** github.com/gokulsgr/dev-space · **Tap:** github.com/gokulsgr/homebrew-tap
- **Local:** `~/Desktop/DevSpace` · tap: `~/Desktop/homebrew-tap`
- **Owner:** gokulsgr (gokul.raj@everquint.com)

---

## Goal

A free, native macOS storage cleaner **for developers** — reclaim space that
generic cleaners ignore (Xcode/simulators, node_modules, npm globals, Homebrew
leftovers), plus general storage tools, and eventually match the useful parts of
DaisyDisk / GrandPerspective / CleanMyMac. Motivation: paid apps with short free
trials.

## Key decisions

- **Stack: Tauri + React + TypeScript (Rust backend).** Originally planned as
  SwiftUI (see `.claude/plans/…`), but the user pivoted — they don't know Swift
  and want to maintain it. Chose Tauri over Electron for a tiny (~11 MB) native
  binary. Rust backend is written to stay approachable; see ADDING-A-FEATURE.md.
- **Safety model (non-negotiable):** Trash-only (recoverable), **no `sudo`, no
  permanent delete** except the explicit "empty Trash" action. Two choke points:
  `src-tauri/src/guard.rs` (protected-path denylist) and `trash_cmd.rs` (the only
  delete path). Everything shows preview + size + confirm.
- **Distribution: unsigned, Apple-Silicon-only, Homebrew cask tap.** Not sandboxed
  / not App Store (needs to spawn brew/npm + scan home). See DEPLOY.md.
- **No auto-scan:** every tab waits for a Scan/Measure press (user preference).
- **All tabs stay mounted** (hidden) to preserve state across switches;
  per-tab keyboard listeners gated by `src/active.ts` `ActiveContext`.

## Architecture

```
src/                     React + TS UI
  api.ts                 typed wrappers over every Rust command
  useScan.ts             generic scan/select/apply state hook (most tabs)
  active.ts / nav.ts     active-tab context; dashboard→tab navigation
  components/ScanScreen  generic list screen (header, sections, action bar, FDA banner)
  features/registry.tsx  THE TAB LIST — add a feature = one entry
  features/*Screen.tsx   per-tab UI (+ squarify.ts for the treemap)
src-tauri/src/
  guard.rs trash_cmd.rs  safety choke points
  scan.rs sh.rs paths.rs fmt.rs   fs sizing, safe subprocess, locations
  features/*.rs          one scanner per tab
  lib.rs                 #[tauri::command]s + smoke tests
```

## Tabs (14) and their scanners

Storage (df + category breakdown) · Disk Map (treemap **and** sunburst,
drill-down, volumes, Quick Look) · Xcode (DerivedData/DeviceSupport/simulators,
regenerable vs irreplaceable) · node_modules · System Junk (caches/logs/saved
state) · Apps & Privacy (browser/Mail/Photos caches) · Large & Old Files ·
Downloads · Uninstaller (app + all its Library files) · Startup Items
(LaunchAgents) · Trash Bins (permanent empty, separately guarded) · Toolchains
(brew/nvm/pyenv inventory) · npm Globals (per-node-version) · Orphans (app
leftovers + dev-package orphans).

Machine reality that shaped scanners: **nvm is a shell function, not a binary**
(read `~/.nvm/versions/node/` directly); npm globals are **per node version**;
`~/.Trash` and much of `~/Library` are **TCC-protected** (need Full Disk Access).

## Timeline (chronological)

1. Plan (SwiftUI) → **pivot to Tauri** at user's request; scaffolded via
   `create-tauri-app`, XcodeGen-era Swift work discarded.
2. Core Rust (guard/scan/trash/sh) + 5 dev tabs + generic React ScanScreen.
   Built, 8 Rust tests, app launches.
3. Fixed two Swift→React port regressions (advisor-caught): no auto-scan-on-open
   wiring; risky sections weren't select-one-at-a-time.
4. Keyboard shortcuts (⌘A/⌘⌫/⌘R/⌘1–9/⌘O/Space) + Select-all.
5. Storage dashboard + System Junk/Downloads/Large Files/Trash Bins.
6. Disk Map (treemap) — DaisyDisk-style.
7. "Aurora" redesign (glassy dark-first, gradients, motion, responsive).
8. **Code review (subagent)** found the "silent empty vs Full-Disk-Access-blocked"
   bug → Trash Bins always shows the bin; per-screen FDA banner.
9. Fixes: no auto-scan; preserve tab state (mount-all + ActiveContext);
   responsive layout; Disk Map single-click-to-open folders.
10. Closed the DaisyDisk/CleanMyMac gap: sunburst view, volumes, Quick Look,
    Uninstaller, Apps & Privacy, Startup Items.
11. **Deployed:** GitHub Release v0.1.0 + Homebrew tap; verified clean-room
    `brew install`. Added GitHub Actions release workflow.
12. **v1.0.0** cut (version bumped in the 3 files); release published; tap cask
    bumped; `brew upgrade --cask devspace` verified 0.1.0 → 1.0.0.

## Verification status

- `cargo test` (11 tests): PathGuard denylist + app-bundle carve-out,
  node_modules prune, dir sizing, trash-location guard, and a smoke test that
  runs **all** scanners on the real machine.
- Frontend `tsc` + vite build clean. Release bundle builds; app launches.
- Clean-room `brew install --cask gokulsgr/tap/devspace` verified end-to-end.
- **Not automated:** GUI interaction (can't drive the webview) — manual click-through
  is the remaining human check each round.

## Gotchas discovered

- This machine's Homebrew (v6.0.6, corporate) **enforces tap trust** →
  `brew trust --cask gokulsgr/tap/devspace`. Standard Homebrew doesn't.
- Unsigned app → `xattr -dr com.apple.quarantine /Applications/DevSpace.app`.
- If `xattr` says "No such file", the cask half-installed → `brew reinstall --cask devspace`.
- Rust edition2024 dep needed toolchain ≥1.85 (updated via `rustup update stable`).

## Open follow-ups

- Notarization (removes the xattr step; needs Apple Developer $99/yr).
- Universal/Intel build (currently arm64-only).
- Uninstaller leftover-matching is conservative (bundle-id/exact-name) — may miss
  oddly-named files; everything's pre-selected so users must review.
- Nice-to-have: animated treemap transitions; count-up on free-space number;
  native window vibrancy/transparent titlebar.

## How to ship an update

Bump version in `package.json` + `src-tauri/tauri.conf.json` + `src-tauri/Cargo.toml`,
then either follow DEPLOY.md §3 (manual) or `git tag vX.Y.Z && git push origin vX.Y.Z`
to trigger `.github/workflows/release.yml` (needs `TAP_TOKEN` secret for the auto
cask bump). Colleagues update with `brew upgrade --cask devspace`.
