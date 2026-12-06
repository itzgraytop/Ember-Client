# Ember Client

**Ember Client** is an original desktop **Minecraft: Java Edition** launcher and modular in-game client built with Electron, React, TypeScript, and a Fabric Java client module.

> **Original Product Notice:** Ember Client is an independent application with its own architecture, source code, UI, and branding. It does not copy source code, logos, art, or proprietary infrastructure from Dawn Client, Feather Client, or any other third-party client.

---

## Features Implemented

### Launcher & Customization
- **Original Ember Client Branding:** Uses the supplied `Ember Client crimson EC logo.png` artwork to generate multi-size PNGs (`16×16` to `512×512`) and a multi-resolution Windows `icon.ico`, displays the small logo in the upper-left corner of the custom title bar, and uses a polished near-black & dark crimson interface.
- **Top-Bar Appearance Controls:** Custom frameless window header places the **Appearance** button **immediately to the left of the Minimize button** (`[Appearance] [_] [□] [×]`).
  - *Platform note:* Standard native OS window frames on Windows do not allow placing interactive controls inside the native caption button cluster, so Ember Client uses Electron's frameless window (`frame: false`) with full accessible drag region and native-matching Minimize, Maximize/Restore, and Close buttons.
- **Persistent Appearance Settings:** 5 built-in dark presets (*Crimson Ember*, *Obsidian Blood*, *Molten Hearth*, *Ash Carbon*, *Slate Noir*), contrast-guarded custom accent color, UI scale (`85%–120%`), Comfortable/Compact density, optional home-screen card toggles, reduced visual effects mode, and Restore Defaults.

### Accounts & Security
- **Official Microsoft OAuth 2.0 Flow:** Uses Microsoft's official Device Authorization Grant (`login.microsoftonline.com`) → Xbox Live → XSTS → Minecraft Services (`/authentication/login_with_xbox`, `/entitlements/mcstore`, `/minecraft/profile`).
- **No Password Handling / No Cracked Bypasses:** Passwords are never typed into or stored by Ember Client. Legitimate Minecraft: Java Edition ownership is required.
- **OS Credential Storage:** OAuth refresh/access tokens and CurseForge API keys are encrypted at rest using Electron `safeStorage` (Windows DPAPI / macOS Keychain / Linux Secret Service) and redacted from all logs.
- **HTTPS & Hash Verification:** Game/mod downloads enforce HTTPS against an allowlist of official game/loader/catalog hosts and verify SHA-1 / SHA-512 hashes.

### Profiles, Loaders & Java Management
- **Strictly Isolated Profiles:** Every profile has its own isolated directory (`mods`, `config`, `saves`, `resourcepacks`, `shaderpacks`, `datapacks`, `screenshots`, `logs`, `crash-reports`) with optional intentional sharing for `options.txt` and `servers.dat`.
- **Organization:** Folders, favorites, descriptions, custom icons & banners, create/rename/duplicate/delete/reorder, `.zip` backup/export, and import (`.mrpack`, CurseForge `.zip`, Ember backup `.zip`, or existing instance folders).
- **Verified Multi-Loader Support:** Official Mojang Piston Meta v2 (releases, snapshots, old beta/alpha clearly labeled) + dynamically verified loader compatibility for:
  - **Vanilla**
  - **Fabric** (Fabric Meta v2)
  - **Quilt** (Quilt Meta v3)
  - **NeoForge** (NeoForge Maven + official installer)
  - **Forge** (Forge Promotions/Maven + official installer)
- **Java Runtime Manager:** Auto-detects local Java installations and downloads official **Eclipse Temurin JRE** (Java 21, 17, or 8) via Adoptium API on demand, plus manual executable selection.

### Mods & Modpacks Browser
- **Modrinth API v2** (works out of the box) & **CurseForge Core API v1** (uses your personal CurseForge API key stored securely in Settings — never hardcoded or logged).
- Search & filter by content type (`mod`, `modpack`, `resourcepack`, `shader`, `datapack`), Minecraft version, loader, and sort order with target profile selector.
- **Pre-Install Review Modal:** Verifies compatibility, resolves required dependencies, warns about duplicates/conflicts (e.g., OptiFine vs Sodium), and automatically backs up the profile before modifying files.
- **Content Management:** Installed, Update Available, Incompatible, and Disabled (`.disabled`) states; check & apply updates; download progress, cancel, and retry; CurseForge third-party author download restrictions handled transparently.

### Custom Capes
- PNG validation (magic bytes, 2:1 dimensions `64×32` up to `1024×512`, `<= 2 MB`, transparency detection).
- **Interactive 3D Player & Cape Preview** (drag to orbit 360°, Front/Back camera presets, walking animation toggle).
- Cape library, Mojang API player lookup by username or UUID, assign/replace/remove, per-user opt-in/opt-out consent, persistent audit log.
- Runs honestly in **Local Development Mode** until a remote HTTPS cape service URL is configured in Settings. Reference backend included in `server/cape-service/`.
- Never overwrites official Mojang/Microsoft capes; clearly explains that Vanilla profiles without the Ember module cannot display Ember-only capes.

### In-Game Ember Client Features (`ember-mod/`)
- Shared per-profile JSON config (`<profile>/config/ember-client.json`) editable both inside the launcher's interactive drag-and-drop HUD editor and in-game via the dark crimson Ember Menu (`Right Shift` default).
- Fair-play client-side modules only (zero cheats, reach changes, x-ray, or auto-clickers):
  - **FPS Display**, **Keystrokes**, **CPS Counter**, **Coordinates & Direction**, **Armor & Status Effects**, **Smooth Zoom**, **Waypoints** (with dimension & distance), **Ember Cape Rendering**, and **Safe Unfocused FPS Limiter**.
- Keybind conflict detection in the launcher configurator.
- **Voice Chat Integration:** Offers one-click search/install of **Simple Voice Chat** via Modrinth with clear notices that the server and other players must also run Simple Voice Chat.

### Game Launching & Crash Assistant
- Full Minecraft Java launch pipeline (client JAR, OS-filtered libraries, native extraction, asset index & objects, classpath & JVM/game args, live stdout/stderr console).
- Automatic crash & mod-conflict analyzer detecting Java version mismatches, OutOfMemoryError, missing mod dependencies, duplicate mods, Mixin/loader mismatches, and GPU/OpenGL errors with actionable fixes.

See [FEATURE_CHECKLIST.md](FEATURE_CHECKLIST.md) for the complete Dawn-inspired research comparison and an honest list of planned/unsupported items.

---

## Setup & Configuration

### Prerequisites
- **Node.js 20+** (tested on Node 24) and **npm**
- **Java 21+** (optional — Ember Client can also download Eclipse Temurin Java 21/17/8 automatically inside Settings)
- **Windows 10/11** (primary target; macOS and Linux supported via Electron with portable icons)

### 1. Install Dependencies & Build
```powershell
npm.cmd install
npm.cmd run generate:icons
npm.cmd run build
```

### 2. Run Ember Client (Single Unified Desktop App)
Ember Client ships as **one unified standalone Windows executable (`Ember Client.exe`)** supporting both **Java Edition** and **Bedrock Edition**, plus built-in **Store**, **My Locker**, and an **Owner Studio** section (automatically visible to the owner account `ItzGraytop`, or toggleable in Settings) for adding, pricing, and publishing capes & cosmetics directly inside the client.

```powershell
# Build the single standalone shareable Windows executable (Ember Client.exe)
# Outputs directly to release/shareable/ AND your Windows Desktop (no installer or extra DLLs needed!)
npm.cmd run build:exes

# Or launch from terminal during development:
npm.cmd start
npm.cmd run dev
```

> **Windows PowerShell Execution Policy Note:** If `npm` fails with a script execution error (`npm.ps1 cannot be loaded`), run `npm.cmd` instead.

### 3. Sign In with Microsoft
Clicking **Accounts → Sign In with Microsoft** opens Microsoft's official `login.live.com` OAuth 2.0 sign-in window directly—no extra API keys or Azure setup are required. Ember Client verifies Minecraft: Java Edition ownership through Xbox Live → XSTS → Minecraft Services and stores your refresh token encrypted via Windows DPAPI (`safeStorage`).

*(Optional)* If you prefer Device Code sign-in using your own Microsoft Entra (Azure) App Registration, you can enter your public **Application (client) ID** under **Settings → Custom Microsoft Entra / Azure App Client ID (Optional)** (with *Allow public client flows* enabled).

### 4. Configure CurseForge API Key (Optional)
Modrinth works immediately with zero setup. To enable CurseForge browsing and CurseForge modpack downloads:
1. Create a personal API key at [console.curseforge.com](https://console.curseforge.com/).
2. Open **Ember Client → Settings → CurseForge Core API Key**, paste your key, and click **Save Key**.
3. The key is encrypted using Windows DPAPI (`safeStorage`) and is never written to source files or logs.

### 5. Build the In-Game Fabric Mod (`ember-mod/`, Optional)
The launcher works immediately for launching Vanilla, Fabric, Quilt, Forge, and NeoForge profiles. To compile and auto-bundle the in-game Ember Client HUD/Menu/Zoom/Cape Fabric mod for Minecraft 1.21.1:
```powershell
cd ember-mod
gradle build
```
Once `ember-mod/build/libs/ember-client-mod-0.1.0.jar` exists, Ember Client automatically syncs it into any Fabric profile with **Enable Ember Client in-game Fabric module** checked.

### 6. Run the Optional Cape Sync Backend (`server/cape-service/`)
By default, Capes operate in **Local Development Mode**. To test multi-client syncing:
```powershell
node server/cape-service/index.mjs
```
Then enter `http://127.0.0.1:8787` (or your HTTPS production URL) in **Settings → Remote Ember Cape Backend URL**.

---

## Architecture & Extending Ember Client

```text
src/
├── shared/          # Shared TypeScript interfaces, theme presets, default configs
├── main/
│   ├── auth/        # Official Microsoft OAuth2 -> Xbox -> XSTS -> Minecraft auth
│   ├── catalog/     # Modrinth v2, CurseForge v1, review planner, modpack importer
│   ├── capes/       # PNG validator, Mojang UUID lookup, Local/Remote cape adapter
│   ├── java/        # Local Java discovery & Adoptium Temurin auto-installer
│   ├── launch/      # Verified HTTPS downloader, JVM launcher, crash analyzer
│   ├── loaders/     # Extensible ILoaderProvider registry (Vanilla/Fabric/Quilt/Forge/NeoForge)
│   └── profiles/    # Isolated profile & folder storage, backups, Ember config sync
├── preload/         # Typed contextBridge (`window.ember`)
└── renderer/        # React UI (TitleBar, AppearancePopover, 6 pages, 3D Cape Preview)
ember-mod/           # Fabric Java client mod sharing <profile>/config/ember-client.json
server/cape-service/ # Optional zero-dependency Node REST backend for global cape sync
```

### Adding a New Mod Loader
1. Create a new file in `src/main/loaders/<myLoader>Provider.ts` implementing `ILoaderProvider` (`id`, `displayName`, `getVersionsForMinecraft`, `prepareVersionJson`).
2. Add your loader ID to the `LoaderType` union in `src/shared/types.ts`.
3. Register it in `src/main/loaders/loaderRegistry.ts` via `registerLoaderProvider(myLoaderProvider)`.

### Adding a New Content Catalog Provider
1. Implement status, search, and version lookup functions in `src/main/catalog/<provider>.ts` returning `ProviderStatus`, `ContentSearchResult[]`, and `ContentVersion[]`.
2. Add the provider ID to `ContentProviderId` in `src/shared/types.ts` and register it in `src/main/catalog/catalogRegistry.ts`.
3. Add its trusted download domain(s) to `TRUSTED_DOWNLOAD_HOSTS` in `src/main/launch/downloader.ts`.

---

## Known Limitations
- **Minecraft: Java + Bedrock Edition:** Java Edition supports full isolated profiles, multi-loader launching, Modrinth/CurseForge mods, and Ember's modular Fabric HUD. Bedrock Edition (Windows 10/11) supports official Release & Preview detection/launching, Quick-Join Server profiles, `.mcpack`/`.mcaddon`/`.mcworld` importing, and world backup (Java mod loaders do not apply to Bedrock).
- **In-game Ember Client mod (`ember-mod/`)** targets Fabric 1.21.1 and requires building with Gradle before its JAR is auto-synced into Fabric profiles (the launcher still launches all supported versions and loaders without it).
- **Custom Entra Device Code Flow (Optional):** Standard Microsoft browser OAuth sign-in works immediately out of the box; supplying your own Microsoft Entra Client ID in Settings is optional and only needed if you want Device Code sign-in under your own Azure App Registration.
- **CurseForge Author Restrictions:** When a CurseForge mod author disables third-party API distribution, Ember Client honestly flags the file and provides a direct link to the official CurseForge file page instead of scraping.
- **Cape Sync:** Defaults to Local Development Mode until you host and configure an HTTPS cape backend.
