package com.emberclient.mod.config;

import com.emberclient.mod.EmberClientMod;
import com.emberclient.mod.module.EmberModule;
import com.emberclient.mod.module.ModuleManager;
import com.emberclient.mod.module.Setting;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.fabricmc.loader.api.FabricLoader;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Versioned JSON configuration manager stored strictly in the active Minecraft
 * profile's config folder (<profile>/config/ember-client-mod.json).
 * Recovers cleanly with safe defaults if missing or damaged.
 */
public final class ConfigManager {
    public static final int SCHEMA_VERSION = 1;
    private static final String CONFIG_FILE_NAME = "ember-client-mod.json";
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    private final ModuleManager moduleManager;
    private final Path configPath;
    private boolean menuTransitionsEnabled = true;
    private float menuBackdropOpacity = 0.72f;

    public ConfigManager(ModuleManager moduleManager) {
        this.moduleManager = moduleManager;
        this.configPath = FabricLoader.getInstance().getConfigDir().resolve(CONFIG_FILE_NAME);
    }

    public Path getConfigPath() {
        return configPath;
    }

    public boolean isMenuTransitionsEnabled() {
        return menuTransitionsEnabled;
    }

    public void setMenuTransitionsEnabled(boolean enabled) {
        this.menuTransitionsEnabled = enabled;
    }

    public float getMenuBackdropOpacity() {
        return menuBackdropOpacity;
    }

    public void setMenuBackdropOpacity(float opacity) {
        if (Float.isNaN(opacity) || Float.isInfinite(opacity)) {
            this.menuBackdropOpacity = 0.72f;
        } else {
            this.menuBackdropOpacity = Math.max(0.35f, Math.min(0.95f, opacity));
        }
    }

    public void load() {
        if (!Files.exists(configPath)) {
            save();
            return;
        }

        try {
            String raw = Files.readString(configPath, StandardCharsets.UTF_8);
            JsonObject root = GSON.fromJson(raw, JsonObject.class);
            if (root == null) {
                throw new IllegalStateException("Empty config file");
            }

            if (root.has("menu") && root.get("menu").isJsonObject()) {
                JsonObject menu = root.getAsJsonObject("menu");
                if (menu.has("transitionsEnabled") && menu.get("transitionsEnabled").isJsonPrimitive()) {
                    setMenuTransitionsEnabled(menu.get("transitionsEnabled").getAsBoolean());
                }
                if (menu.has("backdropOpacity") && menu.get("backdropOpacity").isJsonPrimitive()) {
                    setMenuBackdropOpacity(menu.get("backdropOpacity").getAsFloat());
                }
            }

            if (root.has("modules") && root.get("modules").isJsonObject()) {
                JsonObject modulesObj = root.getAsJsonObject("modules");
                for (EmberModule module : moduleManager.getModules()) {
                    JsonElement modEl = modulesObj.get(module.getId());
                    if (modEl == null || !modEl.isJsonObject()) continue;
                    JsonObject modObj = modEl.getAsJsonObject();

                    if (modObj.has("enabled") && modObj.get("enabled").isJsonPrimitive()) {
                        module.setEnabled(modObj.get("enabled").getAsBoolean());
                    }

                    if (modObj.has("settings") && modObj.get("settings").isJsonObject()) {
                        JsonObject settingsObj = modObj.getAsJsonObject("settings");
                        for (Setting<?> setting : module.getSettings()) {
                            if (settingsObj.has(setting.getId())) {
                                try {
                                    setting.fromJson(settingsObj.get(setting.getId()));
                                } catch (Exception ex) {
                                    setting.reset();
                                }
                            }
                        }
                    }
                }
            }
        } catch (Exception ex) {
            EmberClientMod.LOGGER.warn("Damaged Ember Client config detected at {}; backing up and loading defaults.", configPath, ex);
            backupCorruptConfig();
            resetToDefaults();
            save();
        }
    }

    public void save() {
        try {
            Files.createDirectories(configPath.getParent());

            JsonObject root = new JsonObject();
            root.addProperty("schemaVersion", SCHEMA_VERSION);

            JsonObject menu = new JsonObject();
            menu.addProperty("transitionsEnabled", menuTransitionsEnabled);
            menu.addProperty("backdropOpacity", Math.round(menuBackdropOpacity * 100f) / 100f);
            root.add("menu", menu);

            JsonObject modulesObj = new JsonObject();
            for (EmberModule module : moduleManager.getModules()) {
                JsonObject modObj = new JsonObject();
                modObj.addProperty("enabled", module.isEnabled());

                JsonObject settingsObj = new JsonObject();
                for (Setting<?> setting : module.getSettings()) {
                    settingsObj.add(setting.getId(), setting.toJson());
                }
                modObj.add("settings", settingsObj);
                modulesObj.add(module.getId(), modObj);
            }
            root.add("modules", modulesObj);

            Path tmp = configPath.resolveSibling(CONFIG_FILE_NAME + ".tmp");
            Files.writeString(tmp, GSON.toJson(root), StandardCharsets.UTF_8);
            Files.move(tmp, configPath, StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception ex) {
            EmberClientMod.LOGGER.error("Failed to save Ember Client config to {}", configPath, ex);
        }
    }

    public void resetToDefaults() {
        this.menuTransitionsEnabled = true;
        this.menuBackdropOpacity = 0.72f;
        moduleManager.resetAllDefaults();
    }

    private void backupCorruptConfig() {
        try {
            Path backup = configPath.resolveSibling(CONFIG_FILE_NAME + ".corrupt.bak");
            Files.copy(configPath, backup, StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception ignored) {
            // Best-effort backup only
        }
    }
}
