package com.emberclient.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * Shared configuration schema synced between the Ember Client desktop launcher
 * and the in-game Fabric mod at <profile>/config/ember-client.json.
 */
public class EmberConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path CONFIG_PATH =
            FabricLoader.getInstance().getConfigDir().resolve("ember-client.json");

    public int schemaVersion = 1;
    public String menuKeybind = "RSHIFT";
    public String themeAccent = "#dc2626";
    public Modules modules = new Modules();

    public static class HudPosition {
        public double x;
        public double y;
        public double scale;

        public HudPosition() {
            this(0.02, 0.03, 1.0);
        }

        public HudPosition(double x, double y, double scale) {
            this.x = x;
            this.y = y;
            this.scale = scale;
        }
    }

    public static class Waypoint {
        public String id = "";
        public String name = "Waypoint";
        public int x = 0;
        public int y = 64;
        public int z = 0;
        public String dimension = "minecraft:overworld";
        public String color = "#ef4444";
        public boolean enabled = true;
    }

    public static class Modules {
        public FpsConfig fps = new FpsConfig();
        public KeystrokesConfig keystrokes = new KeystrokesConfig();
        public CpsConfig cps = new CpsConfig();
        public CoordinatesConfig coordinates = new CoordinatesConfig();
        public ArmorStatusConfig armorStatus = new ArmorStatusConfig();
        public ZoomConfig zoom = new ZoomConfig();
        public WaypointsConfig waypoints = new WaypointsConfig();
        public CapesConfig capes = new CapesConfig();
        public PerformanceConfig performance = new PerformanceConfig();
    }

    public static class FpsConfig {
        public boolean enabled = true;
        public HudPosition hud = new HudPosition(0.02, 0.03, 1.0);
        public boolean showBackground = true;
        public String label = "FPS";
    }

    public static class KeystrokesConfig {
        public boolean enabled = true;
        public HudPosition hud = new HudPosition(0.02, 0.14, 1.0);
        public boolean showSpace = true;
        public boolean showMouseButtons = true;
        public boolean showCpsInMouse = true;
    }

    public static class CpsConfig {
        public boolean enabled = true;
        public HudPosition hud = new HudPosition(0.02, 0.36, 1.0);
        public boolean showRightClick = true;
        public boolean showBackground = true;
    }

    public static class CoordinatesConfig {
        public boolean enabled = true;
        public HudPosition hud = new HudPosition(0.02, 0.44, 1.0);
        public boolean showDirection = true;
        public boolean showBiome = true;
        public boolean showBackground = true;
    }

    public static class ArmorStatusConfig {
        public boolean enabled = true;
        public HudPosition hud = new HudPosition(0.84, 0.72, 1.0);
        public boolean showDurabilityPercent = true;
        public boolean showStatusEffects = true;
    }

    public static class ZoomConfig {
        public boolean enabled = true;
        public String keybind = "C";
        public double zoomFactor = 4.0;
        public boolean smoothCamera = true;
        public boolean scrollAdjust = true;
    }

    public static class WaypointsConfig {
        public boolean enabled = true;
        public String toggleKeybind = "B";
        public boolean showDistance = true;
        public int maxRenderDistance = 2000;
        public List<Waypoint> items = new ArrayList<>();
    }

    public static class CapesConfig {
        public boolean enabled = true;
        public boolean renderOwnCape = true;
        public boolean renderOtherEmberCapes = true;
        public boolean respectMojangCapes = true;
    }

    public static class PerformanceConfig {
        public boolean enabled = true;
        public int unfocusedFpsLimit = 30;
        public boolean reduceParticlesWhenLowFps = false;
        public boolean fastCloudToggle = true;
    }

    public static EmberConfig load() {
        try {
            if (Files.exists(CONFIG_PATH)) {
                String json = Files.readString(CONFIG_PATH);
                EmberConfig parsed = GSON.fromJson(json, EmberConfig.class);
                if (parsed != null) {
                    if (parsed.modules == null) parsed.modules = new Modules();
                    return parsed;
                }
            }
        } catch (Exception ignored) {
            // Fall back to defaults cleanly
        }
        EmberConfig defaults = new EmberConfig();
        defaults.save();
        return defaults;
    }

    public void save() {
        try {
            Files.createDirectories(CONFIG_PATH.getParent());
            Files.writeString(CONFIG_PATH, GSON.toJson(this));
        } catch (IOException ignored) {
            // Non-fatal
        }
    }
}
