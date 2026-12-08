package com.emberclient.mod.cosmetics;

import com.emberclient.mod.EmberClientMod;
import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.util.Identifier;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Caches cape textures and cosmetic preview thumbnails as Minecraft NativeImageBackedTextures.
 * Reads launcher-mirrored cape files from <profile>/config/ember-capes.json and supports
 * dynamic updates when the player equips a cape from the in-game Cosmetics tab.
 */
public final class EmberCapeTextureCache {
    private static final Gson GSON = new Gson();
    private static final Map<String, Identifier> PLAYER_CAPES = new ConcurrentHashMap<>();
    private static final Map<String, Identifier> PREVIEW_TEXTURES = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> FAILED_PREVIEWS = new ConcurrentHashMap<>();

    private EmberCapeTextureCache() {}

    public static void reloadFromDisk() {
        PLAYER_CAPES.clear();
        Path configDir = FabricLoader.getInstance().getConfigDir();
        Path manifestPath = configDir.resolve("ember-capes.json");
        Path capesDir = configDir.resolve("ember-capes");
        if (!Files.exists(manifestPath)) return;

        try {
            JsonObject root = GSON.fromJson(Files.readString(manifestPath), JsonObject.class);
            if (root == null || !root.has("assignments") || !root.get("assignments").isJsonObject()) return;

            JsonObject assignments = root.getAsJsonObject("assignments");
            for (Map.Entry<String, JsonElement> entry : assignments.entrySet()) {
                if (!entry.getValue().isJsonObject()) continue;
                String uuidNoDash = normalizeUuid(entry.getKey());
                JsonObject obj = entry.getValue().getAsJsonObject();
                if (!obj.has("capeFile") || !obj.get("capeFile").isJsonPrimitive()) continue;

                Path pngPath = capesDir.resolve(obj.get("capeFile").getAsString());
                if (!Files.exists(pngPath)) continue;

                byte[] bytes = Files.readAllBytes(pngPath);
                registerCapeBytes(uuidNoDash, bytes);
            }
        } catch (Exception ex) {
            EmberClientMod.LOGGER.warn("Could not load local Ember cape mirror: {}", ex.getMessage());
        }
    }

    public static void setPlayerCapeFromDataUrl(String uuidRaw, String dataUrl) {
        String uuidNoDash = normalizeUuid(uuidRaw);
        if (uuidNoDash.isEmpty()) return;
        if (dataUrl == null || dataUrl.isBlank()) {
            PLAYER_CAPES.remove(uuidNoDash);
            return;
        }
        byte[] bytes = decodePngDataUrl(dataUrl);
        if (bytes != null) {
            registerCapeBytes(uuidNoDash, bytes);
        }
    }

    public static void setPlayerCapeFromPngBytes(String uuidRaw, byte[] pngBytes) {
        String uuidNoDash = normalizeUuid(uuidRaw);
        if (uuidNoDash.isEmpty() || pngBytes == null || pngBytes.length < 8) return;
        registerCapeBytes(uuidNoDash, pngBytes);
    }

    public static void clearPlayerCape(String uuidRaw) {
        String uuidNoDash = normalizeUuid(uuidRaw);
        if (!uuidNoDash.isEmpty()) {
            PLAYER_CAPES.remove(uuidNoDash);
        }
    }

    public static Identifier getCapeTextureFor(UUID playerUuid) {
        if (playerUuid == null) return null;
        return PLAYER_CAPES.get(normalizeUuid(playerUuid.toString()));
    }

    public static Identifier getOrLoadPreviewTexture(String itemId, String dataUrl) {
        if (itemId == null || dataUrl == null || dataUrl.isBlank()) return null;
        String safeKey = itemId.toLowerCase().replaceAll("[^a-z0-9_/-]", "_");
        Identifier existing = PREVIEW_TEXTURES.get(safeKey);
        if (existing != null) return existing;
        if (FAILED_PREVIEWS.containsKey(safeKey)) return null;

        byte[] bytes = decodePngDataUrl(dataUrl);
        if (bytes == null) {
            FAILED_PREVIEWS.put(safeKey, Boolean.TRUE);
            return null;
        }

        try (InputStream in = new ByteArrayInputStream(bytes)) {
            NativeImage img = NativeImage.read(in);
            Identifier texId = Identifier.of("emberclient", "cosmetic_preview/" + safeKey);
            NativeImageBackedTexture tex = new NativeImageBackedTexture(img);
            MinecraftClient.getInstance().getTextureManager().registerTexture(texId, tex);
            PREVIEW_TEXTURES.put(safeKey, texId);
            return texId;
        } catch (Exception ex) {
            FAILED_PREVIEWS.put(safeKey, Boolean.TRUE);
            return null;
        }
    }

    private static void registerCapeBytes(String uuidNoDash, byte[] pngBytes) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc == null || pngBytes == null || pngBytes.length < 8) return;
        mc.execute(() -> {
            try (InputStream in = new ByteArrayInputStream(pngBytes)) {
                NativeImage img = NativeImage.read(in);
                Identifier texId = Identifier.of("emberclient", "capes/" + uuidNoDash);
                NativeImageBackedTexture tex = new NativeImageBackedTexture(img);
                mc.getTextureManager().registerTexture(texId, tex);
                PLAYER_CAPES.put(uuidNoDash, texId);
            } catch (Exception ex) {
                EmberClientMod.LOGGER.warn("Invalid cape PNG for {}: {}", uuidNoDash, ex.getMessage());
            }
        });
    }

    private static byte[] decodePngDataUrl(String dataUrl) {
        try {
            int comma = dataUrl.indexOf(',');
            if (comma < 0) return null;
            String header = dataUrl.substring(0, comma).toLowerCase();
            if (!header.contains("image/png") || !header.contains("base64")) {
                return null;
            }
            return Base64.getDecoder().decode(dataUrl.substring(comma + 1).trim());
        } catch (Exception ex) {
            return null;
        }
    }

    public static String normalizeUuid(String raw) {
        if (raw == null) return "";
        return raw.replace("-", "").trim().toLowerCase();
    }
}
