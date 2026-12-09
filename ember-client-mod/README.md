# Ember Client Mod (`ember-client-mod`)

Original client-side Minecraft mod for **Ember Client**, featuring a modular settings framework, a live informational **Armor HUD**, an in-game **Ember Cosmetics** browser/previewer, and a non-pausing crimson-and-charcoal menu.

---

## Supported Version & Loader Matrix

One compiled mod JAR is strictly tied to a specific Minecraft version and mod loader. Do **not** drop a `1.21.1` Fabric JAR into another Minecraft version or loader (such as Forge, NeoForge, or Vanilla).

| Minecraft Version | Mod Loader | Minimum Loader | Required Dependency | Required Java | Mod Version | Production Artifact |
| --- | --- | --- | --- | --- | --- | --- |
| `26.3` | **Fabric** (unobfuscated) | `0.20.0` (tested `0.20.1`) | Fabric API (`0.168.0+26.3`) | **Java 25+** | `1.0.0` | `dist/ember-client-1.0.0-mc26.3-fabric.jar` |
| `1.21.1` | **Fabric** | `0.16.0` (tested `0.16.10`) | Fabric API (`0.116.19+1.21.1`) | **Java 21+** | `1.0.0` | `dist/ember-client-1.0.0-mc1.21.1-fabric.jar` |

> **Compatibility Enforcement:** If a profile uses Vanilla, Forge, NeoForge, Quilt, or a Minecraft version not listed in `assets/mod-manifest.json`, the Ember Client launcher displays a clear incompatibility notice and will **not** silently launch that profile without the required Ember mod while `Ember Mod` is enabled.

---

## Included Features

- **Configurable In-Game Menu (`Right Shift` default)**
  - Configurable in Minecraft's **Options → Controls → Key Binds → Ember Client**.
  - Never opens while typing in chat, signs, anvils, command blocks, or any active screen.
  - Non-pausing, client-side, responsive across window sizes, resolutions, and GUI scales.
  - Supports mouse clicks, scroll wheel, slider dragging, and keyboard shortcuts (`1` Modules, `2` Cosmetics, `3` Settings, `Tab` cycle tabs, `Esc` close).
- **Modular Framework & Versioned JSON Config**
  - Reusable typed settings: `ToggleSetting`, `SliderSetting`, `ChoiceSetting`, `ColorSetting`, `KeybindSetting`, `HudPositionSetting`, `ScaleSetting`.
  - Saved per profile at `<profile>/config/ember-client-mod.json` (`schemaVersion: 1`) using atomic writes.
  - Damaged or invalid config files are automatically backed up to `ember-client-mod.json.corrupt.bak` and safely restored to defaults without crashing.
- **Armor HUD Module (`armor_hud`)**
  - Displays equipped armor item icons and live durability (Helmet → Chestplate → Leggings → Boots).
  - Configurable icons toggle, durability toggle, durability format (`Percentage`, `Remaining`, `Remaining / Max`), layout direction (`Vertical` / `Horizontal`), `Only When Equipped`, panel backdrop toggle, accent color swatches, normalized HUD position (X/Y sliders + corner presets), and HUD scale (`0.6x`–`2.0x`).
  - Strictly informational — never modifies armor values or gameplay mechanics.
- **Ember Capes Module (`ember_capes`) & Cosmetics Tab**
  - Displays ownership status (`Equipped`, `Owned`, `Available in Store`, `Unavailable`, `Loading`), visual preview area, rarity, price, and real `Equip` / `Unequip` controls synced with the Ember backend.
  - Preserves official Minecraft / Microsoft capes by default.

---

## How to Open the Source Project

1. Open IntelliJ IDEA (recommended) or VS Code with the Java Extension Pack.
2. Open the **`ember-client-mod/`** folder directly as a Gradle project (`File → Open → .../Ember-Client/ember-client-mod`).
3. Ensure Project SDK is set to **Java 21+** (Java 21 or Java 25 compiling with `--release 21`).
4. Let Gradle import the Loom workspace.

---

## How to Build the Production JARs on Windows

### Minecraft 26.3 (Fabric, Java 25)
```powershell
cd ember-client-mod\versions\mc26.3-fabric
.\gradlew.bat clean build
```
- **Production Artifact Path:** `ember-client-mod/dist/ember-client-1.0.0-mc26.3-fabric.jar`

### Minecraft 1.21.1 (Fabric, Java 21+)
```powershell
cd ember-client-mod
.\gradlew.bat clean build
```
- **Production Artifact Path:** `ember-client-mod/dist/ember-client-1.0.0-mc1.21.1-fabric.jar`

- Only the production JARs and `.sha256` files are copied into `ember-client-mod/dist/` (development, unmapped, and `-sources` JARs remain in `build/libs/`).
- After rebuilding a new mod version, update `sha256`, `modVersion`, and `fileName` in `../assets/mod-manifest.json`.

---

## How to Install in a Test Profile

### Automatic (Recommended — Built into Ember Client Launcher)
1. Open **Ember Client**.
2. Select or create a **Minecraft 1.21.1 (Fabric)** profile with the Ember Client mod enabled.
3. The launcher automatically installs and SHA-256 verifies `ember-client-1.0.0-mc1.21.1-fabric.jar` and `fabric-api-0.116.19+1.21.1.jar` inside that profile's isolated `mods/` folder before launch.
4. Use **Repair Ember Files** on Home or Profiles anytime to re-verify or reinstall Ember-managed files.

### Manual Test Profile Installation
1. Install **Fabric Loader `>= 0.16.0`** for **Minecraft `1.21.1`** (Java 21).
2. Copy `ember-client-mod/dist/ember-client-1.0.0-mc1.21.1-fabric.jar` into your test profile's `mods/` folder.
3. Place a compatible **Fabric API** JAR for `1.21.1` (e.g. `fabric-api-0.116.19+1.21.1.jar`) into the same `mods/` folder.
4. Launch Minecraft and press **Right Shift** in-game to open the Ember Client menu.

---

## How Automatic Launcher Installation Works

1. **Isolated Profile Discovery:** Every launcher profile stores its own `gameDirectory` (e.g. `%APPDATA%\Ember Client\ember-data\profiles\<profile-slug>\`). The launcher resolves the profile's mods folder strictly at `<gameDirectory>/mods/` and never touches the global `.minecraft/mods/` folder or other profiles.
2. **Manifest Matching (`assets/mod-manifest.json`):** `src/main/mod/emberModManager.ts` matches the profile's exact `(minecraftVersion, loader)` pair and validates `minLoaderVersion`.
3. **Packaged or Configurable Remote Source:**
   - By default, the launcher uses the production JAR bundled at `ember-client-mod/dist/ember-client-1.0.0-mc1.21.1-fabric.jar` (packaged via `extraResources` in `electron-builder-*.yml`).
   - To host the mod JAR remotely (e.g. on GitHub Releases), set `"downloadUrl": "https://..."` in `assets/mod-manifest.json` (or `EMBER_MOD_DOWNLOAD_URL`) alongside the verified `sha256`. No fake URLs are used.
   - Required dependencies (Fabric API) download from the official Modrinth CDN URL listed in the manifest.
4. **Temp Staging + SHA-256 Verification:** Every copied or downloaded file is staged inside `<gameDirectory>/mods/.ember-tmp/`, hashed with SHA-256, verified against `assets/mod-manifest.json`, and atomically moved into `<gameDirectory>/mods/`. Any checksum mismatch deletes the temporary file and aborts launch with a repair prompt.
5. **Safe Repeat Installs & User Mod Protection:** Ember Client records only the exact filenames it installed in `<gameDirectory>/config/ember-managed-mods.json`. Updates and repairs only touch Ember-managed files and never overwrite or delete unrelated user mods. If a user already manually installed another `fabric-api-*.jar`, Ember detects it and avoids creating duplicates.

---

## Cosmetics API Integration & Visibility Rules

### Existing Backend Integration (Signed Player Sessions + Multiplayer 3D Sync)
When launching a profile, the launcher requests a short-lived HMAC-SHA256 signed player-session token from `POST {capeBackendUrl}/api/v1/auth/session` and writes non-sensitive session context (`capeBackendUrl`, `playerUuid`, `playerName`, `sessionToken`, `sessionExpiresAt`) to `<profile>/config/ember-session.json`. No Microsoft passwords, Microsoft access tokens, payment secrets, or admin tokens are ever stored in or embedded into the mod JAR.

Backend endpoints (`server/cape-service/index.mjs`):
- `POST /api/v1/auth/session` — Issues a short-lived 24-hour signed player-session token (`ember.v1.<payload>.<sig>`) scoped strictly to the player UUID.
- `GET /api/v1/store/state` — Reads published cosmetics catalog and the player's real owned/equipped inventory.
- `PUT /api/v1/store/equip` & `PUT /api/v1/store/opt` — Verifies the signed `Authorization: Bearer <sessionToken>` header (rejects tampered/expired/mismatched tokens; strictly required when `EMBER_REQUIRE_SESSION_TOKEN=1`) and enforces server-side ownership before changing equipped slots.
- `GET /api/v1/cosmetics/player/{uuid}` & `GET /api/v1/cosmetics/players?uuids=...` — Returns compact multiplayer loadout payloads (`optedIn`, equipped items, `modelTransform`, Blockbench `.java` model geometry, and `textureUrl`) so other opted-in Ember Client users can download, cache, and render each other's equipped 3D cosmetics in-world.
- `GET /api/v1/cosmetics/texture/{itemId}` — Serves raw cached PNG textures for equipped 3D cosmetics.
- `GET /api/v1/cape-texture/{uuid}` — Serves opted-in direct Ember cape textures.

When no backend URL is configured, the Cosmetics tab displays a clearly labeled **Development Preview Mode (Offline)** catalog where paid items are marked `Available in Store` and cannot be unlocked or equipped locally.

### Visibility & Remaining Production Hardening
- **Capes & 3D Blockbench Cosmetics:** Equipped capes and Blockbench `.java` 3D cosmetics (wings, hats, cloaks, auras) render on both the local player and other opted-in Ember Client players in-world via `EmberCosmeticFeatureRenderer` (`1.21.1`) / `EmberCosmeticRenderLayer` (`26.3`) and `MultiplayerCosmeticSyncManager`.
- **Note on Backend Deployment:** Redeploy the updated `server/cape-service/index.mjs` to your hosted backend so the new `/api/v1/auth/session` and `/api/v1/cosmetics/player/{uuid}` endpoints are live online.
- **Remaining Hardening:** Adding server-side Mojang proof-of-possession verification when minting `/api/v1/auth/session` tokens and automated webhook-verified payment fulfillment (Stripe/Tebex) for paid items.

---

## Current Limitations & Roadmap for More Versions / Loaders

- **Single Target Build (v1.0.0):** Currently targets **Minecraft `1.21.1` on Fabric** only.
- **Adding More Versions/Loaders:**
  - Add dedicated versioned Gradle subprojects or Stonecutter/Architectury branches (e.g. `1.21.4-fabric`, `1.21.1-neoforge`) so each build compiles against its exact mappings and loader API.
  - Copy each remapped production JAR into `ember-client-mod/dist/` with its version-and-loader filename (e.g. `ember-client-1.0.0-mc1.21.4-fabric.jar`) and add a corresponding entry + SHA-256 + dependencies block to `assets/mod-manifest.json`.
  - The launcher's `emberModManager.ts` will automatically support each new manifest entry with zero changes to the installation pipeline.
