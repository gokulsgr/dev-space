# Deploying DevSpace to your team

This is the complete, tested playbook for shipping DevSpace to colleagues via a
Homebrew tap. It reflects exactly what was done for v0.1.0 and verified with a
clean-room install.

- **Source repo:** `github.com/gokulsgr/dev-space`
- **Tap repo:** `github.com/gokulsgr/homebrew-tap` (holds the cask)
- **Local tap clone:** `~/Desktop/homebrew-tap`
- **Distribution:** direct `.dmg` in a GitHub Release, installed via the tap
- **Signing:** currently **unsigned** (Apple Silicon only)

---

## 1. What a colleague runs (share this)

```sh
# If your Homebrew enforces tap trust (corporate builds do), trust it first:
brew trust --cask gokulsgr/tap/devspace        # skip on standard Homebrew

brew install --cask gokulsgr/tap/devspace

# The app is unsigned, so clear the Gatekeeper quarantine once:
xattr -dr com.apple.quarantine /Applications/DevSpace.app

open -a DevSpace
```

Updating later (after you publish a new version):

```sh
brew upgrade --cask devspace
```

> **Apple Silicon only.** The cask declares `depends_on arch: :arm64`. Intel Macs
> need a universal build (see §6).

---

## 2. One-time setup (already done — for reference / re-creation)

### 2a. Create the tap repository

A "tap" is just a GitHub repo named **`homebrew-tap`**. Homebrew maps
`gokulsgr/tap` → `github.com/gokulsgr/homebrew-tap`.

```sh
mkdir -p ~/Desktop/homebrew-tap/Casks && cd ~/Desktop/homebrew-tap
git init -b main
# add Casks/devspace.rb (see 2b) and a README
git add -A && git commit -m "Add DevSpace cask"
gh repo create gokulsgr/homebrew-tap --public --source=. --remote=origin --push
```

### 2b. The cask — `Casks/devspace.rb`

```ruby
cask "devspace" do
  version "0.1.0"
  sha256 "<sha256 of the .dmg>"

  url "https://github.com/gokulsgr/dev-space/releases/download/v#{version}/DevSpace_#{version}_aarch64.dmg"
  name "DevSpace"
  desc "Native macOS storage cleaner for developers"
  homepage "https://github.com/gokulsgr/dev-space"

  depends_on arch: :arm64
  app "DevSpace.app"

  zap trash: [
    "~/Library/Application Support/com.gokulraj.devspace",
    "~/Library/Preferences/com.gokulraj.devspace.plist",
    "~/Library/Caches/com.gokulraj.devspace",
    "~/Library/WebKit/com.gokulraj.devspace",
  ]
end
```

---

## 3. Cutting a release — manual (the tested path)

Do this every time you want to ship a new version.

```sh
cd ~/Desktop/DevSpace

# 1. Bump the version in all THREE files (keep them identical):
#    package.json  ->  "version"
#    src-tauri/tauri.conf.json  ->  "version"
#    src-tauri/Cargo.toml  ->  version
VER=0.2.0

# 2. Build the signed-adhoc bundle
npm run tauri build
DMG="src-tauri/target/release/bundle/dmg/DevSpace_${VER}_aarch64.dmg"

# 3. Publish a GitHub Release with the .dmg
git commit -am "release: v${VER}" && git push
gh release create "v${VER}" "$DMG" --title "DevSpace ${VER}" --notes "…"

# 4. Bump the cask (version + sha256) and push the tap
SHA=$(shasum -a 256 "$DMG" | awk '{print $1}')
cd ~/Desktop/homebrew-tap
sed -i '' -E "s/version \"[^\"]*\"/version \"${VER}\"/" Casks/devspace.rb
sed -i '' -E "s/sha256 \"[^\"]*\"/sha256 \"${SHA}\"/" Casks/devspace.rb
git commit -am "DevSpace ${VER}" && git push
```

Colleagues then get it with `brew upgrade --cask devspace`.

---

## 4. Cutting a release — automated (GitHub Actions)

`.github/workflows/release.yml` does steps 2–4 for you. **Push a version tag**
and it builds on a macOS runner, creates the GitHub Release with the `.dmg`, and
(if configured) bumps the tap cask automatically.

```sh
# after bumping the version in the 3 files and committing:
git tag v0.2.0
git push origin v0.2.0
```

For the automatic **cask bump** the workflow needs a token that can push to the
tap repo. Create a fine-grained PAT with **Contents: read/write** on
`gokulsgr/homebrew-tap`, then add it to the `dev-space` repo:

```
GitHub → dev-space → Settings → Secrets and variables → Actions → New secret
Name:  TAP_TOKEN
Value: <the PAT>
```

Without `TAP_TOKEN`, the workflow still builds and publishes the Release; it just
skips the cask bump (you'd do §3 step 4 by hand).

---

## 5. Troubleshooting

| Symptom | Cause / Fix |
| --- | --- |
| `xattr: No such file: /Applications/DevSpace.app` | The app isn't installed at that path. Run `brew reinstall --cask devspace`, then re-run the `xattr` line. |
| `Warning: the following taps are not trusted` (mutagen/ngrok) | Unrelated to DevSpace — those are *other* taps. Ignore. |
| Tap's cask is "ignored / not trusted" | Corporate Homebrew enforces trust: `brew trust --cask gokulsgr/tap/devspace` (or `export HOMEBREW_NO_REQUIRE_TAP_TRUST=1`). |
| "DevSpace can't be opened — unidentified developer" | Unsigned app: `xattr -dr com.apple.quarantine /Applications/DevSpace.app`, or right-click the app → **Open**. |
| Colleague on an **Intel** Mac | Current build is arm64-only. Produce a universal build (§6). |
| `checksum does not match` on install | The cask `sha256` is stale — recompute from the released `.dmg` and update the cask (§3 step 4). |
| `brew upgrade` says "already installed" after you shipped a new version | Brew's local tap copy is stale. Run `brew update` first (it pulls the tap), then `brew upgrade --cask devspace`. |

---

## 6. Future improvements

- **Notarization** (removes the `xattr` step entirely): needs an Apple Developer
  account ($99/yr). Set `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`,
  `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` and Tauri signs + notarizes during
  `npm run tauri build`. See <https://v2.tauri.app/distribute/sign/macos/>.
- **Universal (Intel + Apple Silicon) build**: build with
  `npm run tauri build -- --target universal-apple-darwin` and drop the
  `depends_on arch: :arm64` line from the cask.
- **Auto-update in-app** via the Tauri updater plugin (alternative to `brew upgrade`).
