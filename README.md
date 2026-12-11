# Revonilo Launcher â€“ Open Source PC Game Launcher for Windows and Linux

**All your games. One launcher.** Revonilo Launcher is a local game launcher for Windows 10, Windows 11, and Linux x64. It uses Electron, React, strict TypeScript, Vite, Tailwind CSS, Lucide icons, and SQLite.

The source code is available under the [MIT License](LICENSE).

[**Download for Windows & Linux**](https://github.com/100jkoYT/Revonilo-Launcher-OpenSource/releases/latest) · [**Watch the video**](https://github.com/100jkoYT/Revonilo-Launcher-OpenSource/releases/download/v1.0.4/Revonilo-TikTok-Natural-EN.mp4)

![Revonilo Launcher game library with an example collection](docs/screenshots/library.jpg)

*Example library. Game artwork belongs to its respective owners.*

### Find your next deal

![Revonilo Launcher store comparison and example offers](docs/screenshots/store.jpg)

*Example offers in USD; prices and availability can change.*


## Linux

On Linux, Revonilo Launcher detects installed Steam games from the standard Steam, XDG and Flatpak Steam library locations and can open them through Steam, including titles configured with Proton. It can import and run local executable ELF files and AppImages. A desktop environment with an unlocked Secret Service keyring or KWallet is required for protected library fields. Linux profile data is stored under the user's Electron configuration directory and is tied to the keyring that encrypted it.

Download the Linux x64 AppImage from GitHub Releases, make it executable (`chmod +x Revonilo-Launcher-*.AppImage`), and run it. Some distributions need FUSE 2 to run AppImages. The AppImage is built on Linux and smoke-tested in an isolated virtual desktop; real games, Proton, tray behavior and desktop integration still need live testing. The CI smoke test disables the Chromium sandbox only in its isolated test environment; normal application launches retain it.

For development, install Node.js 24 and npm, then run `npm ci` and `npm run dev`. On a Linux build host, `npm run dist:linux` generates a Linux x64 AppImage in `release`.

The desktop must allow Chromium's renderer sandbox, either through unprivileged user namespaces or the system's supported sandbox configuration.

Linux automatically detects Steam and supports manual games. Epic, Ubisoft, EA, Battle.net, Rockstar, GOG and Xbox discovery currently depends on Windows-specific clients and is unavailable on Linux. Steam handles Proton compatibility. A Proton game may run through Wine processes outside its game directory, so its running state, exit button and playtime tracking may not be available. Linux startup uses a per-user XDG autostart entry, and the desktop must support a system tray to restore a hidden window.

## Install and use

Download the Windows installer from the project's GitHub Releases page and open it to install for the current Windows user. The installer includes the runtime. The installer is unsigned.

On first launch, Revonilo Launcher scans local Steam and Epic manifests. Select **Add game** to choose a trusted standalone Windows game executable. Select a card to open its details, launch it, change its artwork, mark it as a favorite, rename it locally, or hide it from Home without uninstalling. Installed Steam games can be removed through Steam’s confirmation flow; use the relevant platform or system uninstaller for other games. **Ctrl+K** focuses library search.

| Source | Discovery and launching |
| --- | --- |
| Steam | Reads local registry install paths, `libraryfolders.vdf`, and `appmanifest_*.acf`. Checks the install folder and fully-installed flag. Reads cached Steam artwork, including hashed artwork directories. Launches using `steam://rungameid/<appid>`. |
| Epic Games | Reads `.item` files in `%PROGRAMDATA%/Epic/EpicGamesLauncher/Data/Manifests` and configured manifest folders. Checks the installed executable and skips incomplete installs and DLC records. Uses the Epic launch protocol. |
| Manual | Imports a local `.exe` selected through the Windows file picker. Validates the canonical path and PE signature, then starts the program with its installation directory as the working directory. |
| Other sources | Ubisoft Connect, EA App, Battle.net, Rockstar Games, GOG Galaxy, and Xbox / Microsoft Store appear as **Coming soon**. |

Steam and Epic remain responsible for authentication, licensing, parental controls, updates, and platform installations. Platform launch requests require the corresponding client and a registered protocol handler. Store copies keep separate identities. Repeated scans and imports deduplicate by platform ID or canonical executable path. Selecting an executable inside a detected platform installation opens that existing game.

**Store** shows a selection of discounted PC games, lets users filter those offers, and searches CheapShark for participating sellers to compare their reported USD prices. Featured deal cards are a sample, not necessarily the cheapest available offer; select a game for the full comparison available from the provider. It sends the search term to CheapShark and may load Steam-hosted artwork. Prices and availability can vary by region and may be stale; confirm them with the seller. It does not cover every store. Offers open CheapShark's required deal redirect in a browser. Purchases, age restrictions, accounts and payments remain with the store.

From a Store comparison, add up to 25 games to **Wishlist** and optionally set a USD target price. While the application is running, it checks saved games after startup and approximately every six hours; **Check prices** also runs a check on demand. When an available offer reaches a target, it requests one system notification until the price rises above the target or the target is changed. Operating-system notification settings may suppress notifications; checks do not run while the application is closed. The historical low is a single value reported by CheapShark, not a complete price-history graph.

**Collections** groups library games without moving or modifying them. Game details can also contain personal notes. Wishlist entries, collections and notes are stored locally in the protected application database and survive library refreshes.

Steam can include tools, demos, and applications alongside games. The launcher excludes Steamworks Common Redistributables. **Downloads** shows active, paused, or staging Steam transfers reported at the last refresh. Transfer controls and Epic download progress live in the platform clients.

## Library data and settings

Library titles, paths, artwork references, and settings are protected with Windows user-account encryption on first launch. Game identifiers, numeric playtime, favorites, installation flags, and custom image files remain visible locally. Keep access to the same Windows account to read the protected information. The distributed application also uses a minified build and validates its application archive at startup.

- Revonilo Launcher stores favorites, settings, discovery results, launch history, and measured playtime in `%APPDATA%/Nexora Hub/library.sqlite`. Custom covers live in the adjacent `artwork` folder. Built-in artwork and fonts work offline.
- Steam's last-played timestamp and successful Revonilo Launcher launch requests populate **Recently played**. A platform handoff records a launch request. Runtime measurement applies to directly launched manual processes while Revonilo Launcher is open. A bootstrapper that exits after starting another process will have a short measured session.
- Steam playtime and achievement details come from the most recently used Steam account's local cache and may be unavailable or incomplete. Epic playtime only includes processes Revonilo Launcher could track while it was running; it is not the account's total Epic playtime. Achievement data from Epic and manual games is unavailable.
- A completed scan marks disappeared installations unavailable and retains their history. A partially unreadable provider scan retains previous entries and shows a warning.
- **Settings â†’ Scan folders** accepts a Steam library root, its `steamapps` directory, or an Epic manifest directory. Choose a standalone executable through **Add game**.
- Choose English or Slovenian, a light or dark theme, and a preset or custom accent. Library refresh can run on startup, every 15 minutes while Revonilo Launcher is open, or on demand.
- With **Minimize to system tray** enabled, minimizing or closing the window hides it. Double-click the tray icon to reopen it, or choose **Quit** from its menu.

## Development

### Automatic updates

Installed Windows builds and Linux AppImage builds check GitHub Releases on startup and every six hours. An update downloads in the background and can be installed from the update dialog or later in About; selecting Later leaves installation for the user to start. The updater verifies a signed manifest with its embedded Ed25519 public key and checks the downloaded file's hash. The Windows installer is not Authenticode-signed and Windows may display a warning.

To prepare a new Windows release, increase the version in `package.json` and the lockfile, run the required checks, and run `npm run dist`. The command requires the original update signing private key at `.tools/nexora-update-private.pem`, or a path supplied through `NEXORA_UPDATE_SIGN_KEY_FILE`. Keep the private key confidential and backed up outside this repository. Never commit or publish it. Publish the generated installer and `latest.yml` to a new GitHub release. Linux AppImage releases require a Linux build host, the same signing key supplied through `ELECTRON_BUILDER_UPDATE_SIGN_KEY_FILE`, and the generated `latest-linux.yml`. Portable Linux tar archives do not update themselves. See the [electron-builder update guide](https://www.electron.build/docs/features/auto-update/) and [signed manifest guide](https://www.electron.build/docs/features/signed-update-manifests/).

Use Windows x64 with Node.js 24 LTS and npm. Development and packaging require internet access for the initial npm, Electron, and NSIS downloads.

```powershell
npm install
npm run dev
```

The development command compiles the Electron main process and preload, starts Vite on the loopback interface, and opens the desktop window. Renderer edits reload automatically. Restart the development command after changing the main process or preload.

| Command | Result |
| --- | --- |
| `npm run lint` | Checks TypeScript, React, and development scripts with ESLint. |
| `npm run typecheck` | Checks the renderer, shared contract, tests, and Electron sources in strict mode. |
| `npm run test` | Runs Windows filesystem fixtures and SQLite persistence and rollback tests. |
| `npm run build` | Writes compiled Electron files to `out` and renderer assets to `dist`. |
| `npm run dist` | Builds the application and generates the x64 per-user NSIS installer in `release`. |
| `npm run dist:linux` | On Linux, builds the x64 AppImage in `release`. |

The lockfile records the dependency graph. Use `npm ci` for a clean reproducible install. Electron provides SQLite through `node:sqlite`. The project needs no native SQLite addon rebuild. GitHub Actions tests the Linux build and a disposable packaged-app session; the manually triggered Windows update test installs releases on a temporary runner and verifies that settings survive an update. Do not run that installation test on a personal computer.

## Project layout

```text
desktop/main.ts            Window lifecycle, tray, launch orchestration, validated IPC
desktop/preload.ts         Narrow context-isolated renderer bridge
desktop/database.ts        SQLite transactions, discovery state and user metadata
desktop/integrations/      Steam, Epic, standalone executable and VDF adapters
desktop/files.ts           Bounded reads, containment and executable validation
shared/contracts.ts        Renderer-facing types and preferences
src/                       React pages, components, localizations and styles
tests/                     Manifest, executable, launch-target and database fixtures
build/                     Windows icon assets
```

The renderer runs sandboxed with Node integration disabled. Native file dialogs select import paths. Launch IPC accepts a stored game ID. The main process constructs platform URLs from validated identifiers and starts manual executables without a command shell. Scans read manifests and artwork. Revonilo Launcher writes its own data under its application profile.

Platform behavior and security references are available in the [Epic protocol documentation](https://dev.epicgames.com/docs/epic-games-store/protocol-activation), the [Steam browser protocol reference](https://developer.valvesoftware.com/wiki/Steam_browser_protocol), and the [Electron security guide](https://www.electronjs.org/docs/latest/tutorial/security).

