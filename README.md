# Nook

Pet project: a private Arc-style browser with spaces (workspaces) and vertical tabs.
Electron + TypeScript + Svelte, for Windows and macOS (Apple Silicon). License: MIT (`LICENSE`).

![Switching between two spaces: each has its own pinned tabs, folders, colors and session](docs/spaces.gif)

The interface is available in English and Ukrainian (Settings → General → Language).

## Running

```sh
pnpm install
pnpm dev        # development with hot reload of the UI
pnpm start      # build and run
pnpm typecheck  # type checking
pnpm lint       # ESLint
pnpm format     # Prettier (imports are sorted too)
pnpm dist       # Windows installer: dist/Nook-Setup-<version>.exe
pnpm exec electron-builder --mac   # on a Mac, after pnpm build: dist/Nook-<version>-arm64.dmg
```

The installer installs Nook for the current user (no administrator rights) into
`%LOCALAPPDATA%\Programs\Nook` and registers it in Windows as a browser (`build/installer.nsh`).
Making it the default browser is up to the user: "Settings → General" opens
the relevant Windows Settings page. The icon is drawn by `build/make-icon.ps1`.

### macOS

Download `Nook-<version>-arm64.dmg` from the [releases](https://github.com/dmytro-nesteruk/nook/releases),
drag Nook to Applications, and before the first launch run once in Terminal:

```sh
xattr -cr /Applications/Nook.app
```

Nook isn't signed with an Apple Developer ID (only ad-hoc), so without this macOS says the downloaded app
"is damaged". Updates don't need it: Nook downloads them itself (`src/main/mac-update.ts`).
Settings → General → "Make Nook the default browser" asks macOS directly.

### Branches and CI

Work goes to `development`; `main` is what releases are made from. CI (`.github/workflows/ci.yml`) runs on
every push to `development` and `main` and on pull requests into `main`: lint, formatting and types on
Linux, and the app built and packed (`electron-builder --dir`, no installer) on Windows and macOS.

To release, bring `main` up to `development` (a fast-forward: `git push origin development:main`) and run
the Release workflow below. Its release commit lands on `main`, and the workflow merges it back into
`development` by itself.

### Releasing a new version (self-update)

An installed Nook checks GitHub releases every 6 hours and shows
"Nook X.Y.Z · Update" in the sidebar; it downloads and installs only after you click it (tabs are kept).

Releases are published on GitHub in [dmytro-nesteruk/nook](https://github.com/dmytro-nesteruk/nook)
(the `publish` section in `electron-builder.yml`). Builds made before this section was added
don't look for updates: they need to be reinstalled once.

Releases are made by GitHub Actions (`.github/workflows/release.yml`): on GitHub, open
**Actions → Release → Run workflow** and leave "version" empty (the version is picked from the commits)
or enter `patch`, `minor`, `major` or an exact `X.Y.Z`. It runs with the repository's own token;
nothing has to be set up locally.

1. `pnpm release` ([release-it](https://github.com/release-it/release-it), `.release-it.json`) checks the
   project (`lint`, `format:check`, `typecheck`), picks the next version from the commits since the last
   tag (`fix:` → 0.1.1, `feat:` → 0.2.0), writes them to `CHANGELOG.md`, commits
   `chore(release): vX.Y.Z`, tags `vX.Y.Z`, pushes, and creates a **draft** release "Nook X.Y.Z"
   with the changelog as its notes.
2. Windows and macOS machines build in parallel and upload their files into the draft:
   `Nook-Setup-X.Y.Z.exe` + `latest.yml`, `Nook-X.Y.Z-arm64.dmg` / `-mac.zip` + `latest-mac.yml`.
3. The draft is published. Installed copies of Nook never see drafts, so they never see a release
   with only some of its files. If a build fails, rerun the failed jobs on the run's page.

The very first release is version `0.1.0`: it was never published, and the commits before
Conventional Commits were adopted give release-it nothing to pick a version from.

To see which version and changelog the next release would get: `pnpm release --dry-run` (changes nothing).

### Commits and Git hooks

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):
`feat: …`, `fix(split): …`, `docs: …`, `chore: …`. The release version and changelog are built from them.
[Lefthook](https://lefthook.dev) (`lefthook.yml`, installed by `pnpm install`) runs:

- before a commit: Prettier and ESLint on the staged files;
- on the commit message: commitlint (`commitlint.config.mjs`);
- before a push: `pnpm typecheck`.

Skip the hooks once: `LEFTHOOK=0 git commit …`.

## How it works

- `src/main/` — main process: window, tabs (each a separate `WebContentsView`), spaces, menu.
  The button beside the shield in the address bar opens the site panel (as Arc's site controls): pin, screenshot
  (`capture.ts`: an area, the visible part or the whole page, to the clipboard, and "Save"), copy link, find,
  the site's tracking protection and permissions (ask, allowed or blocked, per profile).
  Auto-archive (`archive.ts`, as in Arc): unpinned tabs left unseen for 12 hours (Settings → General: a day,
  a week, a month or never) close and go to `archive.json`, the last 100; Ctrl+K finds and restores them.
  `intro.ts` — the welcome window on first launch (language, Arc import, default browser, privacy, shortcuts)
  and "What's new" after an update: the notes are `src/shared/whatsnew.ts`, written for people in every
  language; add an entry there before a release that has something to tell.
  - `browser.ts` — the core; `split.ts` — split view (up to 3 tabs side by side); `privacy.ts` — session settings; `store.ts` — state persistence; `url.ts` — address bar.
- `src/preload/` — bridge between the UI and the main process (sites don't get it).
- `src/renderer/` — sidebar UI in Svelte.
- `src/shared/` — shared types; `src/shared/i18n/` — interface strings: `en.ts` (source) and `uk.ts`.
  A new language is a new dictionary file plus an entry in `i18n/index.ts`.

The profile (spaces, tabs, cookies) of an installed Nook is `%APPDATA%\Nook`
(macOS: `~/Library/Application Support/Nook`). Running from source (`pnpm dev`/`pnpm start`) uses
a separate profile `Nook Dev` next to it, so both can run at the same time.

### Import from Arc

Settings → General → "Import from Arc": pick Arc's `StorableSidebar.json`
(Windows: `%LOCALAPPDATA%\Packages\TheBrowserCompany.Arc_…\LocalCache\Local\Arc`,
macOS: `~/Library/Application Support/Arc`). The chosen spaces become new spaces with their pinned tabs
and folders (optionally the open tabs too), the space's color as is and the nearest icon (Arc's icons and common emoji
are matched to Nook's line icons); nothing existing changes. Passwords, history and cookies
aren't imported. The format isn't documented: `src/main/arc-import.ts` skips whatever it doesn't recognize.

## Privacy

- Each profile has its own session: its own cookies, logins, cache and storage. A space uses a
  profile (a new one gets the active space's, as in Arc; "Profile" in a space's menu changes it): a tab
  moves between spaces of one profile as it is, to another profile's space it loads anew.
- Ad and tracker blocking (Ghostery: EasyList, EasyPrivacy, uBlock Origin).
- Tracking protection (Settings → Privacy, each can be turned off; the site panel, opened by the shield,
  turns them all off for a site, along with ad blocking). See `src/main/protection.ts` and `src/preload/protect.ts`.
  - Clean links: tracking parameters (`utm_*`, `fbclid`, `gclid` and the like) are removed before a page loads.
  - Third-party cookies: requests to another site than the page's neither send nor set cookies, and
    scripts in another site's frame get none.
  - Device details: `navigator.userAgentData` gives no exact OS version, CPU architecture or model.
  - Fingerprinting: canvas, WebGL and audio readouts get faint noise of their own per site, profile and
    launch; the graphics card reads as "WebKit WebGL", 8 cores and 8 GB. In-page replacements can be
    noticed (unlike Brave's, which are in the engine): they stop sites matching your visits, not
    from seeing that something is changed. Off on Google's sign-in pages.
- HTTPS-only (with HTTP fallback on consent), encrypted DNS (DoH, Quad9 by default).
- Temporary space: an in-memory session only.
- Extensions from the Chrome Web Store — only in permanent spaces; each space has its own extension data.
- Packaged app: cookies on disk are encrypted (DPAPI); `--inspect`, `NODE_OPTIONS`
  and running as Node are disabled; `app.asar` integrity is verified.
- `Sec-GPC` and `DNT` headers, no telemetry, no "Electron" in the User-Agent.
- Signing in to Google: Google refuses sign-in in embedded Chromium ("This browser or app may not
  be secure"), so for `accounts.google.com` only Nook sends a current Firefox User-Agent and no
  Chromium client hints (`Sec-CH-UA*`), as other Electron browsers do. Every other site, Gmail and the
  rest of Google included, sees the usual User-Agent. See `src/main/google-signin.ts`.
- macOS: passkeys (iCloud Keychain, Touch ID) need an Apple-signed app, so Nook fails passkey
  requests at once (`src/preload/site.ts`) and sites offer another way to sign in instead of hanging.
  Not on `accounts.google.com`: Google notices the replaced function and refuses sign-in.
- Update check — a request to GitHub every 6 hours; nothing is downloaded without "Update".
- Permissions (camera, microphone, geolocation, notifications) are denied by default.
- WebRTC doesn't expose local IP addresses; spell checking (which contacts Google) is disabled.
- Deleting a profile's last space erases all the profile's data.

## Hotkeys

| Keys                      | macOS            | Action                                                  |
| ------------------------- | ---------------- | ------------------------------------------------------- |
| Ctrl+T                    | ⌘T               | New tab                                                 |
| Ctrl+L                    | ⌘L               | Address bar                                             |
| Ctrl+W                    | ⌘W               | Close tab (a pinned tab is only unloaded)               |
| Ctrl+Shift+T              | ⇧⌘T              | Reopen closed tab                                       |
| Ctrl+Tab / Ctrl+Shift+Tab | ⌃Tab / ⌃⇧Tab     | Next / previous tab                                     |
| Ctrl+D                    | ⌘D               | Pin / unpin                                             |
| Ctrl+1…9                  | ⌘1…9             | Go to space                                             |
| Ctrl+Shift+N              | ⇧⌘N              | Temporary space                                         |
| Ctrl+Alt+N                | ⌥⌘N              | Mini window                                             |
| Ctrl+K                    | ⌘K               | Command palette                                         |
| Ctrl+click on a tab       | ⌘+click on a tab | Show beside the active one (split view)                 |
| Drag a tab onto the page  | (same)           | Put it on that side of the pane (split view, up to 3)   |
| Drag in the pinned area   | (same)           | Reorder, move into / out of a folder (nested)           |
| Drag the sidebar's edge   | (same)           | Resize it (double-click: the default width)             |
| Ctrl+F, F3 / Shift+F3     | ⌘F, ⌘G / ⇧⌘G     | Find on page                                            |
| Ctrl+Shift+2              | ⇧⌘2              | Screenshot: an area, the visible part or the whole page |
| Ctrl+,                    | ⌘,               | Settings                                                |
| Ctrl+S                    | ⌘S               | Hide / show sidebar                                     |
| Ctrl+R, F5 / Ctrl+Shift+R | ⌘R / ⇧⌘R         | Reload / bypass cache                                   |
| Alt+← / Alt+→             | ⌘[ / ⌘]          | Back / forward                                          |
| Ctrl+= / Ctrl+- / Ctrl+0  | ⌘= / ⌘- / ⌘0     | Zoom                                                    |
| F12                       | ⌥⌘I              | Developer tools                                         |

## Roadmap

1. ~~Skeleton and MVP: spaces, vertical tabs, pinned tabs~~
2. ~~Privacy: Ghostery blocker, permission prompts, HTTPS-only, DoH, temporary space~~
3. ~~Command palette, split view, mini window, find on page, downloads~~
4. ~~Extensions (Chrome Web Store), installer, self-update~~
