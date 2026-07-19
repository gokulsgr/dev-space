# Distribution & Updates

How DevSpace gets to your colleagues, and **how they update when you add a feature**.

Since everyone on the team is a developer with Homebrew, a **Homebrew cask tap**
is the cleanest channel: one command to install, one command to update, and the
"latest version" lives in a repo you control.

---

## TL;DR — how a teammate updates

```bash
brew upgrade --cask devspace
```

That's the whole answer. When you ship a new feature (new release), they run that
and get it. `brew update && brew upgrade` (their normal routine) also picks it up.

To install the first time:

```bash
brew tap gokulsgr/tap            # one-time: point brew at your tap repo
brew install --cask devspace
```

---

## One-time setup (maintainer)

### 1. Create the tap repository

A "tap" is just a GitHub repo named **`homebrew-tap`** under your account
(`github.com/gokulsgr/homebrew-tap`). Homebrew maps `gokulsgr/tap` → that repo.

```
homebrew-tap/
└── Casks/
    └── devspace.rb
```

### 2. The cask file — `Casks/devspace.rb`

```ruby
cask "devspace" do
  version "0.1.0"
  sha256 "REPLACE_WITH_DMG_SHA256"

  url "https://github.com/gokulsgr/dev-space/releases/download/v#{version}/DevSpace_#{version}_aarch64.dmg"
  name "DevSpace"
  desc "Native macOS storage cleaner for developers"
  homepage "https://github.com/gokulsgr/dev-space"

  app "DevSpace.app"

  # DevSpace is not sandboxed and needs Full Disk Access (granted by the user).
  zap trash: [
    "~/Library/Application Support/com.gokulraj.devspace",
    "~/Library/Preferences/com.gokulraj.devspace.plist",
  ]
end
```

Compute the sha256 after building the `.dmg`:

```bash
shasum -a 256 src-tauri/target/release/bundle/dmg/DevSpace_0.1.0_aarch64.dmg
```

---

## Cutting a release (every time you add a feature)

1. Bump the version in **three** places (keep them in sync):
   - `package.json` → `"version"`
   - `src-tauri/tauri.conf.json` → `"version"`
   - `src-tauri/Cargo.toml` → `version`
2. Build the bundle:
   ```bash
   npm run tauri build
   ```
   Output: `src-tauri/target/release/bundle/dmg/DevSpace_<version>_aarch64.dmg`
3. Create a GitHub Release tagged `v<version>` and upload the `.dmg`.
4. In `homebrew-tap`, update `version` + `sha256` in `Casks/devspace.rb` and push.
5. Teammates run `brew upgrade --cask devspace`. Done.

> Steps 2–4 can be automated with a GitHub Actions workflow triggered on tag push
> (build → create release → open a PR to the tap). Add `.github/workflows/release.yml`
> when you want it; the manual flow above is fine to start.

---

## Code signing & notarization

macOS Gatekeeper blocks unsigned apps by default. Options, cheapest first:

- **Unsigned (free, fine for a small team):** ship the `.dmg` as-is. On first
  open, each teammate right-clicks the app → **Open**, or runs
  `xattr -dr com.apple.quarantine /Applications/DevSpace.app` once. Homebrew cask
  installs still work.
- **Notarized (recommended for real distribution):** requires an Apple Developer
  account ($99/yr). Set these env vars and Tauri signs + notarizes during build:
  ```bash
  export APPLE_CERTIFICATE=…            # base64 Developer ID cert
  export APPLE_CERTIFICATE_PASSWORD=…
  export APPLE_ID=…  APPLE_PASSWORD=…  APPLE_TEAM_ID=…
  npm run tauri build
  ```
  See <https://v2.tauri.app/distribute/sign/macos/>. This removes the
  right-click-to-open step entirely.

DevSpace is intentionally **not** sandboxed and **not** on the Mac App Store — it
needs to spawn `brew`/`npm` and scan the whole home directory, which the sandbox
forbids. Direct download / Homebrew cask is the correct channel.

---

## Alternative: in-app auto-update (optional)

If you'd rather not have teammates run `brew upgrade`, Tauri has an **updater
plugin** that checks a JSON endpoint and self-updates the app on launch:
<https://v2.tauri.app/plugin/updater/>. It needs a signing keypair and a hosted
`latest.json`. The Homebrew route is simpler for a dev team, so DevSpace ships
with that by default — add the updater later if you want zero-touch updates.
