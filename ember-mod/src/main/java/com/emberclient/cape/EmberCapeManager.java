package com.emberclient.cape;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.util.Identifier;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Loads assigned Ember Client capes exported by the launcher (or synced locally)
 * into Minecraft dynamic textures. Never overwrites official Mojang/Microsoft capes.
 */
public final class EmberCapeManager {
    private static final Gson GSON = new Gson();
    private static final Map<String, Identifier> LOADED_CAPES = new HashMap<>();

    private EmberCapeManager() {}

    public static void reloadFromDisk() {
        LOADED_CAPES.clear();
        Path configDir = FabricLoader.getInstance().getConfigDir();
        Path manifestPath = configDir.resolve("ember-capes.json");
        Path capesDir = configDir.resolve("ember-capes");
        if (!Files.exists(manifestPath)) return;

        try {
            JsonObject root = GSON.fromJson(Files.readString(manifestPath), JsonObject.class);
            if (root == null || !root.has("assignments")) return;
            JsonObject assignments = root.getAsJsonObject("assignments");

            for (Map.Entry<String, JsonElement> entry : assignments.entrySet()) {
                String uuidNoDash = entry.getKey().replace("-", "").toLowerCase();
                JsonObject obj = entry.getValue().getAsJsonObject();
                if (!obj.has("capeFile")) continue;
                Path pngPath = capesDir.resolve(obj.get("capeFile").getAsString());
                if (!Files.exists(pngPath)) continue;

                try (InputStream in = Files.newInputStream(pngPath)) {
                    NativeImage img = NativeImage.read(in);
                    Identifier texId = Identifier.of("emberclient", "capes/" + uuidNoDash);
                    MinecraftClient.getInstance().execute(() -> {
                        NativeImageBackedTexture tex = new NativeImageBackedTexture(img);
                        MinecraftClient.getInstance().getTextureManager().registerTexture(texId, tex);
                        LOADED_CAPES.put(uuidNoDash, texId);
                    });
                }
            }
        } catch (Exception ignored) {
            // Never crash Minecraft if local cape mirror is missing or malformed
        }
    }

    public static Identifier getCapeTextureFor(UUID playerUuid) {
        if (playerUuid == null) return null;
        String key = playerUuid.toString().replace("-", "").toLowerCase();
        return LOADED_CAPES.get(key);
    }
}
