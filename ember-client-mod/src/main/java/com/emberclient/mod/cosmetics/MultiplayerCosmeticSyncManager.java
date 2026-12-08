package com.emberclient.mod.cosmetics;

import com.emberclient.mod.EmberClientMod;
import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.util.Identifier;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Fetches and caches equipped 3D cosmetics & PNG textures for BOTH the local player
 * and other Ember Client players in the world via /api/v1/cosmetics/player/{uuid}
 * and /api/v1/cosmetics/texture/{itemId}.
 */
public final class MultiplayerCosmeticSyncManager {
    public record ModelTransform(
            String anchor,
            float offsetX, float offsetY, float offsetZ,
            float rotX, float rotY, float rotZ,
            float scale
    ) {
        public static ModelTransform defaults() {
            return new ModelTransform("body", 0f, 0f, 0f, 0f, 0f, 0f, 1f);
        }
    }

    public record EquippedCosmeticRenderData(
            String id,
            String name,
            String category,
            int previewColor,
            String textureUrl,
            ModelTransform transform,
            JavaModelGeometryParser.ParsedModel parsedModel
    ) {}

    public record PlayerLoadout(
            String uuid,
            boolean optedIn,
            long fetchedAtMs,
            List<EquippedCosmeticRenderData> equipped
    ) {}

    private static final Gson GSON = new Gson();
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(6))
            .build();
    private static final long CACHE_TTL_MS = 45_000L;

    private static final Map<String, PlayerLoadout> LOADOUT_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, Long> IN_FLIGHT_FETCHES = new ConcurrentHashMap<>();
    private static final Map<String, Identifier> REMOTE_TEXTURES = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> TEXTURE_IN_FLIGHT = new ConcurrentHashMap<>();

    private MultiplayerCosmeticSyncManager() {}

    public static void invalidatePlayer(String uuidRaw) {
        String key = EmberCapeTextureCache.normalizeUuid(uuidRaw);
        if (!key.isEmpty()) {
            LOADOUT_CACHE.remove(key);
            IN_FLIGHT_FETCHES.remove(key);
        }
    }

    public static PlayerLoadout getPlayerLoadout(UUID playerUuid) {
        if (playerUuid == null) return null;
        String key = EmberCapeTextureCache.normalizeUuid(playerUuid.toString());
        PlayerLoadout cached = LOADOUT_CACHE.get(key);
        long now = System.currentTimeMillis();
        if (cached == null || (now - cached.fetchedAtMs()) > CACHE_TTL_MS) {
            triggerPlayerFetch(key);
        }
        return cached;
    }

    public static Identifier getCosmeticTexture(String itemId, String textureRelativeOrAbsUrl) {
        if (itemId == null || textureRelativeOrAbsUrl == null || textureRelativeOrAbsUrl.isBlank()) {
            return null;
        }
        String safeKey = itemId.toLowerCase().replaceAll("[^a-z0-9_/-]", "_");
        Identifier existing = REMOTE_TEXTURES.get(safeKey);
        if (existing != null) return existing;

        if (TEXTURE_IN_FLIGHT.putIfAbsent(safeKey, Boolean.TRUE) == null) {
            String baseUrl = EmberClientMod.getCosmeticsService().getBackendUrl();
            String fullUrl = textureRelativeOrAbsUrl.startsWith("http")
                    ? textureRelativeOrAbsUrl
                    : (baseUrl.isBlank() ? "" : baseUrl + textureRelativeOrAbsUrl);
            if (fullUrl.isBlank()) return null;

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(fullUrl))
                    .timeout(Duration.ofSeconds(8))
                    .GET()
                    .build();
            HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofByteArray())
                    .thenAccept(res -> {
                        if (res.statusCode() < 200 || res.statusCode() >= 300) return;
                        byte[] bytes = res.body();
                        if (bytes == null || bytes.length < 8) return;
                        MinecraftClient mc = MinecraftClient.getInstance();
                        if (mc == null) return;
                        mc.execute(() -> {
                            try (InputStream in = new ByteArrayInputStream(bytes)) {
                                NativeImage img = NativeImage.read(in);
                                Identifier texId = Identifier.of("emberclient", "mp_cosmetic/" + safeKey);
                                mc.getTextureManager().registerTexture(texId, new NativeImageBackedTexture(img));
                                REMOTE_TEXTURES.put(safeKey, texId);
                            } catch (Exception ex) {
                                EmberClientMod.LOGGER.warn("Invalid remote cosmetic PNG for {}: {}", itemId, ex.getMessage());
                            }
                        });
                    })
                    .exceptionally(ex -> null);
        }
        return null;
    }

    private static void triggerPlayerFetch(String cleanUuid) {
        String baseUrl = EmberClientMod.getCosmeticsService() != null
                ? EmberClientMod.getCosmeticsService().getBackendUrl()
                : "";
        if (baseUrl == null || baseUrl.isBlank()) return;

        long now = System.currentTimeMillis();
        Long lastTry = IN_FLIGHT_FETCHES.get(cleanUuid);
        if (lastTry != null && (now - lastTry) < 10_000L) {
            return;
        }
        IN_FLIGHT_FETCHES.put(cleanUuid, now);

        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/api/v1/cosmetics/player/" + cleanUuid))
                .timeout(Duration.ofSeconds(6))
                .header("Accept", "application/json")
                .GET()
                .build();

        HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
                .thenAccept(res -> {
                    if (res.statusCode() < 200 || res.statusCode() >= 300) return;
                    parseAndCachePlayerLoadout(cleanUuid, baseUrl, res.body());
                })
                .exceptionally(ex -> null);
    }

    private static void parseAndCachePlayerLoadout(String cleanUuid, String baseUrl, String jsonBody) {
        try {
            JsonObject root = GSON.fromJson(jsonBody, JsonObject.class);
            if (root == null) return;
            boolean optedIn = !root.has("optedIn") || root.get("optedIn").getAsBoolean();

            List<EquippedCosmeticRenderData> equippedList = new ArrayList<>();
            boolean hasStoreCape = false;

            if (optedIn && root.has("equipped") && root.get("equipped").isJsonArray()) {
                JsonArray arr = root.getAsJsonArray("equipped");
                for (JsonElement el : arr) {
                    if (!el.isJsonObject()) continue;
                    JsonObject obj = el.getAsJsonObject();
                    String id = getStr(obj, "id", "");
                    String name = getStr(obj, "name", "Cosmetic");
                    String category = getStr(obj, "category", "wings").toLowerCase();
                    int previewColor = parseHex(getStr(obj, "previewColor", "#dc2626"), 0xDC2626);
                    String texUrl = getStr(obj, "textureUrl", null);

                    // Parse transform
                    ModelTransform tf = ModelTransform.defaults();
                    if (obj.has("modelTransform") && obj.get("modelTransform").isJsonObject()) {
                        JsonObject t = obj.getAsJsonObject("modelTransform");
                        tf = new ModelTransform(
                                getStr(t, "anchor", "body"),
                                getFloat(t, "offsetX", 0f),
                                getFloat(t, "offsetY", 0f),
                                getFloat(t, "offsetZ", 0f),
                                getFloat(t, "rotX", 0f),
                                getFloat(t, "rotY", 0f),
                                getFloat(t, "rotZ", 0f),
                                Math.max(0.1f, Math.min(4.0f, getFloat(t, "scale", 1f)))
                        );
                    }

                    // Parse first Java model if present
                    JavaModelGeometryParser.ParsedModel parsedModel = null;
                    if (obj.has("javaModels") && obj.get("javaModels").isJsonArray()) {
                        JsonArray models = obj.getAsJsonArray("javaModels");
                        if (!models.isEmpty() && models.get(0).isJsonObject()) {
                            JsonObject jm = models.get(0).getAsJsonObject();
                            int tw = jm.has("textureWidth") && jm.get("textureWidth").isJsonPrimitive()
                                    ? jm.get("textureWidth").getAsInt() : 64;
                            int th = jm.has("textureHeight") && jm.get("textureHeight").isJsonPrimitive()
                                    ? jm.get("textureHeight").getAsInt() : 64;
                            String content = getStr(jm, "content", "");
                            JavaModelGeometryParser.ParsedModel parsed = JavaModelGeometryParser.parse(content, tw, th);
                            if (!parsed.isEmpty()) {
                                parsedModel = parsed;
                            }
                        }
                    }

                    // Sync store cape texture into cape cache for other players in world!
                    if ("cape".equals(category) && parsedModel == null && texUrl != null) {
                        hasStoreCape = true;
                        fetchRemoteCapeIntoCache(cleanUuid, baseUrl + texUrl);
                        continue;
                    }

                    // Pre-warm remote texture for 3D cosmetic
                    if (texUrl != null) {
                        getCosmeticTexture(id, texUrl);
                    }

                    equippedList.add(new EquippedCosmeticRenderData(
                            id, name, category, previewColor, texUrl, tf, parsedModel
                    ));
                }
            }

            if (optedIn && !hasStoreCape && root.has("directCapeUrl") && root.get("directCapeUrl").isJsonPrimitive()) {
                String capeUrl = root.get("directCapeUrl").getAsString();
                if (!capeUrl.isBlank()) {
                    fetchRemoteCapeIntoCache(cleanUuid, capeUrl.startsWith("http") ? capeUrl : baseUrl + capeUrl);
                }
            }

            LOADOUT_CACHE.put(
                    cleanUuid,
                    new PlayerLoadout(cleanUuid, optedIn, System.currentTimeMillis(), Collections.unmodifiableList(equippedList))
            );
        } catch (Exception ex) {
            EmberClientMod.LOGGER.warn("Failed parsing multiplayer cosmetics for {}: {}", cleanUuid, ex.getMessage());
        }
    }

    private static void fetchRemoteCapeIntoCache(String cleanUuid, String fullUrl) {
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(fullUrl))
                .timeout(Duration.ofSeconds(6))
                .GET()
                .build();
        HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofByteArray())
                .thenAccept(res -> {
                    if (res.statusCode() >= 200 && res.statusCode() < 300 && res.body() != null && res.body().length > 8) {
                        EmberCapeTextureCache.setPlayerCapeFromPngBytes(cleanUuid, res.body());
                    }
                })
                .exceptionally(ex -> null);
    }

    private static String getStr(JsonObject obj, String key, String fallback) {
        if (obj == null || !obj.has(key)) return fallback;
        JsonElement el = obj.get(key);
        if (el == null || el.isJsonNull() || !el.isJsonPrimitive()) return fallback;
        return el.getAsString();
    }

    private static float getFloat(JsonObject obj, String key, float fallback) {
        if (obj == null || !obj.has(key)) return fallback;
        JsonElement el = obj.get(key);
        if (el == null || !el.isJsonPrimitive() || !el.getAsJsonPrimitive().isNumber()) return fallback;
        return el.getAsFloat();
    }

    private static int parseHex(String raw, int fallback) {
        try {
            String s = raw.trim();
            if (s.startsWith("#")) s = s.substring(1);
            return Integer.parseInt(s, 16) & 0xFFFFFF;
        } catch (Exception ex) {
            return fallback;
        }
    }
}
