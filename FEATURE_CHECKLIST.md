# Ember Client — Feature Research & Implementation Checklist

This checklist documents comparable user-facing feature categories observed in public documentation for **Dawn Client** (formerly Feather Client, `dawn.gg`) and tracks what **Ember Client** implements independently using its own original architecture, UI, and branding.

> **Independence Notice:** Ember Client is an original, independent Minecraft: Java Edition launcher and client. It does not copy Dawn Client or Feather Client source code, assets, logos, or proprietary infrastructure.

---

## 1. Launcher Core & Branding
- [x] Custom frameless dark red / near-black window with Ember Client crimson EC logo in the upper-left header
- [x] Multi-resolution Windows `.ico` and PNG app icons generated directly from the supplied Ember Client artwork
- [x] Appearance / Customization button placed immediately to the left of the Minimize window button
- [x] Theme presets (Crimson Ember, Obsidian Blood, Ash Carbon, Molten Hearth, Slate Minimal) + custom accent color with contrast guard
- [x] Interface scale (85%–120%), compact/comfortable spacing, optional home-screen cards, reduced visual effects, restore defaults
- [x] Persistent user settings restored on restart

## 2. Accounts & Security
- [x] Official Microsoft OAuth2 sign-in flow (Device Code flow via Microsoft Entra/Live -> Xbox Live -> XSTS -> Minecraft Services)
- [x] Game ownership entitlement check (`/entitlements/mcstore` & `/minecraft/profile`) — no cracked/offline bypasses
- [x] OS-backed token encryption via Electron `safeStorage` (Windows DPAPI / macOS Keychain / Linux Secret Service)
- [x] Multiple signed-in accounts, switch active account, sign out / remove stored credentials
- [x] Zero password entry/storage; secrets/tokens redacted from logs; HTTPS allowlist & hash verification

## 3. Profiles, Organization & Mod Loaders
- [x] Fully isolated per-profile game directories (`mods`, `config`, `saves`, `resourcepacks`, `shaderpacks`, `screenshots`, `options.txt`)
- [x] Optional intentional sharing of selected files (`options.txt`, `servers.dat`)
- [x] Profile CRUD: create, rename, duplicate, delete, reorder, launch
- [x] Profile folders (create, rename, delete, move profiles between folders), favorites, descriptions, custom icons & banners
- [x] Profile backup / export (`.zip`) and import (existing instance folder, `.mrpack`, CurseForge `.zip`)
- [x] Game version selector with official Mojang metadata: stable releases, snapshots, old_beta, old_alpha clearly labeled
- [x] Verified multi-loader support via extensible `ILoaderProvider` registry:
  - [x] **Vanilla** (Mojang Piston Meta v2)
  - [x] **Fabric** (Fabric Meta v2)
  - [x] **Quilt** (Quilt Meta v3)
  - [x] **NeoForge** (NeoForge Maven API + official installer)
  - [x] **Forge** (Forge Promotions/Maven + official installer)
- [x] Dynamic loader compatibility checks (loaders only offered when metadata confirms support for the chosen Minecraft version)
- [x] Automatic local Java discovery + managed Adoptium Temurin Java runtime download + manual Java path override

## 4. Mods & Modpacks Browser
- [x] Official **Modrinth API v2** integration (mods, modpacks, resource packs, shaders, datapacks)
- [x] Official **CurseForge Core API v1** integration (user-supplied API key stored via `safeStorage`, never hardcoded/logged, honest status when unconfigured)
- [x] Search, version/loader/category/content-type filters, target profile selector
- [x] Installed, update-available, incompatible, and disabled (`.jar.disabled`) states
- [x] Pre-install Review Modal checking required dependencies, optional dependencies, and potential conflicts/duplicates + automatic pre-change profile backup
- [x] Download progress, cancel, retry, SHA1/SHA512 verification, and clear error reporting
- [x] Modpack installation into new isolated profiles (`.mrpack` and CurseForge `.zip` with honest third-party distribution restriction handling)

## 5. Custom Capes, Cosmetics Store & Owner Studio (Two Desktop Apps)
- [x] Separate **Ember Client** (Player App) and **Ember Client Studio (Owner)** (Dev/Owner App) desktop shortcuts & packaged Windows `.exe` — both can run side-by-side simultaneously with instant live sync
- [x] **Ember Client Studio (Owner):** Create, price, feature, publish/unpublish, edit, and delete capes & cosmetics (`cape`, `wings`, `aura`, `hat`, `cloak`, `badge`), attach optional HTTPS Stripe/Tebex/Ko-fi checkout links, grant/revoke cosmetics for Minecraft usernames or UUIDs, and inspect the audit log
- [x] **Ember Client Store & Locker:** Players browse published capes and cosmetics, filter by category, preview capes in 3D, claim free items or open configured checkout links (plus Local Dev Preview unlock when no payment link/backend is configured), and equip/unequip owned cosmetics per slot
- [x] Cape PNG upload with strict validation (PNG magic bytes, 2:1 dimensions 64×32 up to 1024×512, max 2 MB, transparency report)
- [x] Interactive 3D Minecraft player + cape preview (drag rotate, front/back presets, walk animation toggle)
- [x] Cape library with thumbnails, dimensions, usage count, delete
- [x] User lookup by Minecraft username or UUID via official Mojang Profile API
- [x] Assign, replace, remove cape; per-user opt-in / opt-out consent controls; visibility notice; persistent audit log
- [x] Adapter architecture supporting **Local Development Mode** (clearly labeled as local-only) and **Remote HTTPS Backend Mode** + standalone reference server (`server/cape-service/`)
- [x] Never overwrites official Mojang/Microsoft capes; clearly explains Vanilla vs Ember-enabled cape visibility

## 6. In-Game Ember Client Features (Modular, Fair, Client-Side Only)
- [x] Shared per-profile JSON configuration (`<profile>/config/ember-client.json`) edited both in launcher and in-game
- [x] Buildable Fabric Java mod (`ember-mod/`) with dark red/black Ember Menu (configurable keybind, default Right Shift) & interactive HUD editor
- [x] Launcher-side interactive drag-and-drop HUD layout editor + module toggle/config + keybind conflict detection
- [x] Modules included (strictly fair, no cheats/x-ray/reach/auto-clickers):
  - [x] FPS Display
  - [x] Keystrokes Display (WASD, Space, LMB/RMB)
  - [x] CPS Display (LMB/RMB rolling 1-second counter)
  - [x] Coordinates & Facing Direction Display
  - [x] Armor & Status Effects Display
  - [x] Smooth Zoom (configurable keybind & magnification level)
  - [x] Waypoints (per-dimension name, color, X/Y/Z, distance indicator)
  - [x] Ember Cape Renderer (non-destructive to Mojang capes, respects opt-out)
  - [x] Safe Client Performance Options (unfocused FPS cap, quick cloud/particle toggles)
- [x] Voice Chat integration helper: one-click install of **Simple Voice Chat** via Modrinth with clear server & client requirement notice

## 7. Launching & Crash Assistance
- [x] Full Minecraft Java launch pipeline (assets, libraries, OS natives, classpath, JVM/game args)
- [x] Live launch progress stages & cancel support + live game console output viewer
- [x] Automatic crash-report & stdout/stderr analyzer identifying Java version mismatch, OutOfMemoryError, missing mod dependencies, duplicate mods, wrong loader/MC version, and graphics/OpenGL driver failures with actionable fix steps

## 8. Dual-Edition & Honestly Out-of-Scope / Planned Items
- [x] **Minecraft: Bedrock Edition launching & management (Windows 10/11)** — Edition Switcher (`Java` / `Bedrock`) at the top of the sidebar; detects installed Bedrock Release & Preview packages (UWP & GDK), launches via official Windows shell/protocol, supports Bedrock launch & Quick-Join Server profiles, `.mcpack`/`.mcaddon`/`.mcworld` import, local world `.mcworld` backup, and `com.mojang` pack inspection. (Java mod loaders & Ember's Java Fabric HUD mod remain Java-Edition-specific.)
- [ ] **Proprietary competitive matchmaking / MCPVP ranked queues** — Dawn-specific third-party service; not part of Ember Client.
- [ ] **In-game Music / Spotify player widget** — Planned for a future release.
- [ ] **Built-in Friends / P2P "Play Together" world-hosting tunnel** — Planned; requires dedicated signaling/relay infrastructure (for now, users can install established mods like Essential/e4mc if desired, or play on standard servers).
- [ ] **Hosted production Ember Cape Server** — Reference backend is included in `server/cape-service/`; launcher defaults to Local Development Mode until you deploy/configure your own HTTPS cape backend.
- [ ] **Forge / NeoForge native Ember in-game mod builds** — Launcher supports launching & modding Vanilla, Fabric, Quilt, Forge, and NeoForge profiles; the bundled `ember-mod/` source currently targets Fabric 1.21.1 (multi-loader Architectury port is planned).
