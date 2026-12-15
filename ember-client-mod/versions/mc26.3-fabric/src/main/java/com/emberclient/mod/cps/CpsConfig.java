package com.emberclient.mod.cps;

import com.emberclient.mod.EmberClientMod;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Persisted configuration for the Ember Client CPS HUD module.
 */
public final class CpsConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path CONFIG_PATH = FabricLoader.getInstance().getConfigDir().resolve("ember-cps.json");

    public static final int[] BG_COLOR_PRESETS = {
            0x110D10, // Charcoal Obsidian
            0x000000, // Pure Black
            0x2A0B0E, // Deep Crimson
            0x0C172A, // Midnight Blue
            0x0B2215, // Forest Dark
            0x1E162B, // Dark Violet
            0x262626, // Slate Gray
            0xF5F0F1  // Light Frosted
    };

    public static final int[] TEXT_COLOR_PRESETS = {
            0xFFFFFF, // White
            0xEF4444, // Ember Red
            0xF97316, // Fiery Orange
            0xFACC15, // Gold
            0x4ADE80, // Emerald
            0x38BDF8, // Sky Blue
            0xC084FC, // Violet
            0x111111  // Dark Ink
    };

    private static CpsConfig instance = new CpsConfig();

    public boolean enabled = false;
    public float posX = 0.02f;
    public float posY = 0.04f;
    public float scale = 1.0f;
    public boolean showLeftClick = true;
    public boolean showRightClick = true;
    public boolean showLabel = true;
    public boolean showBackground = true;
    public int backgroundColor = 0x110D10;
    public float backgroundOpacity = 0.78f;
    public int textColor = 0xFFFFFF;

    public static CpsConfig get() {
        return instance;
    }

    public static void load() {
        if (!Files.exists(CONFIG_PATH)) {
            instance = new CpsConfig();
            return;
        }
        try {
            String raw = Files.readString(CONFIG_PATH, StandardCharsets.UTF_8);
            if (!raw.isEmpty() && raw.charAt(0) == '\uFEFF') raw = raw.substring(1);
            CpsConfig loaded = GSON.fromJson(raw, CpsConfig.class);
            if (loaded != null) {
                loaded.clamp();
                instance = loaded;
            }
        } catch (Exception ex) {
            EmberClientMod.LOGGER.warn("Could not load ember-cps.json: {}", ex.getMessage());
            instance = new CpsConfig();
        }
    }

    public static void save() {
        try {
            instance.clamp();
            Files.createDirectories(CONFIG_PATH.getParent());
            Files.writeString(CONFIG_PATH, GSON.toJson(instance), StandardCharsets.UTF_8);
        } catch (Exception ex) {
            EmberClientMod.LOGGER.warn("Could not save ember-cps.json: {}", ex.getMessage());
        }
    }

    public void resetDefaults() {
        posX = 0.02f;
        posY = 0.04f;
        scale = 1.0f;
        showLeftClick = true;
        showRightClick = true;
        showLabel = true;
        showBackground = true;
        backgroundColor = 0x110D10;
        backgroundOpacity = 0.78f;
        textColor = 0xFFFFFF;
        save();
    }

    public void clamp() {
        posX = Math.max(0.0f, Math.min(0.96f, posX));
        posY = Math.max(0.0f, Math.min(0.96f, posY));
        scale = Math.max(0.6f, Math.min(2.5f, scale));
        backgroundOpacity = Math.max(0.0f, Math.min(1.0f, backgroundOpacity));
        backgroundColor &= 0xFFFFFF;
        textColor &= 0xFFFFFF;
        if (!showLeftClick && !showRightClick) {
            showLeftClick = true;
        }
    }
}
