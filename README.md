# Nook

Pet project: a private Arc-style browser with spaces (workspaces) and vertical tabs.
Electron + TypeScript + Svelte. License: MIT (`LICENSE`).

The interface is available in English and Ukrainian (Settings → General → Language).

## Running

```sh
pnpm install
pnpm dev        # development with hot reload of the UI
pnpm start      # build and run
pnpm typecheck  # type checking
pnpm lint       # ESLint
pnpm format     # Prettier (imports are sorted too)
pnpm dist       # installer: dist/Nook-Setup-<version>.exe
```

The installer installs Nook for the current user (no administrator rights) into
`%LOCALAPPDATA%\Programs\Nook` and registers it in Windows as a browser (`build/installer.nsh`).
Making it the default browser is up to the user: "Settings → General" opens
the relevant Windows Settings page. The icon is drawn by `build/make-icon.ps1`.

### Releasing a new version (self-update)

An installed Nook checks GitHub releases every 6 hours and shows
"Nook X.Y.Z · Update" in the sidebar; it downloads and installs only after you click it (tabs are kept).

Releases are published on GitHub in [dmytro-nesteruk/nook](https://github.com/dmytro-nesteruk/nook)
(the `publish` section in `electron-builder.yml`). Builds made before this section was added
don't look for updates: they need to be reinstalled once.

Releases are made by GitHub Actions (`.github/workflows/release.yml`): on GitHub, open
**Actions → Release → Run workflow** and leave "version" empty (the version is picked from the commits)
or enter `patch`, `minor`, `major` or an exact `X.Y.Z`. The workflow runs `pnpm release` on Windows
with the repository's own token; nothing has to be set up locally.

`pnpm release` ([release-it](https://github.com/release-it/release-it), `.release-it.json`):

1. checks the project: `lint`, `format:check`, `typecheck`;
2. picks the next version from the commits since the last tag (`fix:` → 0.1.1, `feat:` → 0.2.0)
   and writes them to `CHANGELOG.md`;
3. builds the installer with the new version (`pnpm dist`);
4. commits `chore(release): vX.Y.Z`, tags `vX.Y.Z` and pushes;
5. creates the GitHub release "Nook X.Y.Z" with the changelog as its notes, uploads the installer
   and `latest.yml` while it is still a draft, and only then publishes it, so an installed Nook
   never sees a release without files.

The very first release is version `0.1.0`: it was never published, and the commits before
Conventional Commits were adopted give release-it nothing to pick a version from.

Locally (from `main`, with everything pushed) the same works with a GitHub token in `GH_TOKEN`,
e.g. the one Git already uses for `git push` (only in the current terminal window):

```powershell
$env:GH_TOKEN = ("protocol=https`nhost=github.com`n`n" | git credential fill | Select-String '^password=').Line.Substring(9)
pnpm release --dry-run          # a rehearsal that changes nothing
pnpm release                    # asks for confirmation at every step; or pnpm release 1.0.0
```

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
  - `browser.ts` — the core; `split.ts` — split view (up to 3 tabs side by side); `privacy.ts` — session settings; `store.ts` — state persistence; `url.ts` — address bar.
- `src/preload/` — bridge between the UI and the main process (sites don't get it).
- `src/renderer/` — sidebar UI in Svelte.
- `src/shared/` — shared types; `src/shared/i18n/` — interface strings: `en.ts` (source) and `uk.ts`.
  A new language is a new dictionary file plus an entry in `i18n/index.ts`.

The profile (spaces, tabs, cookies) of an installed Nook is `%APPDATA%\Nook`.
Running from source (`pnpm dev`/`pnpm start`) uses a separate profile `%APPDATA%\Nook Dev`,
so both can run at the same time.

## Privacy

- Each space has its own session: its own cookies, logins, cache and storage.
- Ad and tracker blocking (Ghostery: EasyList, EasyPrivacy, uBlock Origin).
- HTTPS-only (with HTTP fallback on consent), encrypted DNS (DoH, Quad9 by default).
- Temporary space: an in-memory session only.
- Extensions from the Chrome Web Store — only in permanent spaces; each space has its own extension data.
- Packaged app: cookies on disk are encrypted (DPAPI); `--inspect`, `NODE_OPTIONS`
  and running as Node are disabled; `app.asar` integrity is verified.
- `Sec-GPC` and `DNT` headers, no telemetry, no "Electron" in the User-Agent.
- Update check — a request to GitHub every 6 hours; nothing is downloaded without "Update".
- Permissions (camera, microphone, geolocation, notifications) are denied by default.
- WebRTC doesn't expose local IP addresses; spell checking (which contacts Google) is disabled.
- Deleting a space erases all its data.

## Hotkeys

| Keys                      | macOS            | Action                                    |
| ------------------------- | ---------------- | ----------------------------------------- |
| Ctrl+T                    | ⌘T               | New tab                                   |
| Ctrl+L                    | ⌘L               | Address bar                               |
| Ctrl+W                    | ⌘W               | Close tab (a pinned tab is only unloaded) |
| Ctrl+Shift+T              | ⇧⌘T              | Reopen closed tab                         |
| Ctrl+Tab / Ctrl+Shift+Tab | ⌃Tab / ⌃⇧Tab     | Next / previous tab                       |
| Ctrl+D                    | ⌘D               | Pin / unpin                               |
| Ctrl+1…9                  | ⌘1…9             | Go to space                               |
| Ctrl+Shift+N              | ⇧⌘N              | Temporary space                           |
| Ctrl+Alt+N                | ⌥⌘N              | Mini window                               |
| Ctrl+K                    | ⌘K               | Command palette                           |
| Ctrl+click on a tab       | ⌘+click on a tab | Show beside the active one (split view)   |
| Ctrl+F, F3 / Shift+F3     | ⌘F, ⌘G / ⇧⌘G     | Find on page                              |
| Ctrl+,                    | ⌘,               | Settings                                  |
| Ctrl+S                    | ⌘S               | Hide / show sidebar                       |
| Ctrl+R, F5 / Ctrl+Shift+R | ⌘R / ⇧⌘R         | Reload / bypass cache                     |
| Alt+← / Alt+→             | ⌘[ / ⌘]          | Back / forward                            |
| Ctrl+= / Ctrl+- / Ctrl+0  | ⌘= / ⌘- / ⌘0     | Zoom                                      |
| F12                       | ⌥⌘I              | Developer tools                           |

## Roadmap

1. ~~Skeleton and MVP: spaces, vertical tabs, pinned tabs~~
2. ~~Privacy: Ghostery blocker, permission prompts, HTTPS-only, DoH, temporary space~~
3. ~~Command palette, split view, mini window, find on page, downloads~~
4. ~~Extensions (Chrome Web Store), installer, self-update~~
