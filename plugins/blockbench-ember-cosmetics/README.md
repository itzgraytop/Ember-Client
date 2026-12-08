# Ember Client Cosmetics — Blockbench Plugin

This Blockbench plugin connects Blockbench Desktop (and Blockbench Web) to **Ember Client → Owner Studio → Blockbench Models**.

Supports **Generic Models (`free`)**, **Modded Entity (`modded_entity`)**, **Java Block/Item (`java_block`)**, and **Bedrock** projects (cubes, groups, per-face UVs, and Generic Model meshes).

## Install in Blockbench

1. Open **Blockbench**.
2. Go to **File → Plugins…**.
3. Click **Load Plugin from File** (icon at top-right of the Plugins dialog).
4. Select `ember_cosmetics.js` (you can reveal this file directly from **Ember Client → Owner Studio → Blockbench Models → Create in Blockbench / Plugin Setup**).

## Available Actions (`Ember Client` menu & `File → Export`)

- **Send Cosmetic to Ember:** Validates the project, builds a versioned `.embercosmetic.zip` package, and transfers it over `127.0.0.1:47821` into Ember Client's local Model Library (requires Owner Studio to be unlocked and the current session Bridge Token). Never auto-publishes to the player store.
- **Export Ember Cosmetic (`.embercosmetic.zip`):** Validates and saves a versioned package locally so you can import it into **Blockbench Models** via drag-and-drop or the file picker.
- **Validate for Ember Client:** Runs compatibility checks on cubes, UV layout, texture size, and format support.

## Package Format (`schemaVersion: 1`)

Each `.embercosmetic.zip` contains:
- `ember-cosmetic.json` — manifest (`schemaVersion`, `name`, `cosmeticType`, `supportedEdition: "java"`, `defaultTransform`, file pointers)
- `<ModelClass>.java` — Minecraft Java EntityModel (`ModelPartBuilder` / `ModelTransform`)
- `texture.png` — primary UV texture PNG
- `thumbnail.png` — optional 3D preview snapshot
- `<slug>.bbmodel` — optional editable Blockbench source (stored locally only in Ember's Model Library)
