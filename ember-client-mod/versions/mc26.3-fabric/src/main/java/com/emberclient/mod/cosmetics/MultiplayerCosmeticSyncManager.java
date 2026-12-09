package com.emberclient.mod.cosmetics;

import com.emberclient.mod.EmberClientMod;
import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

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
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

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

    public record TextureSlot(
            int index,
            String name,
            String url,
            int uvWidth,
            int uvHeight
    ) {}

    public record AnimKeyframe(
            float time,
            float x,
            float y,
            float z,
            String interpolation
    ) {}

    public record BoneAnim(
            String boneName,
            List<AnimKeyframe> rotation,
            List<AnimKeyframe> position,
            List<AnimKeyframe> scale
    ) {}

    public record ModelAnimation(
            String name,
            float length,
            String loop,
            List<BoneAnim> bones
    ) {}

    public record EquippedCosmeticRenderData(
            String id,
            String name,
            String category,
            int previewColor,
            String textureUrl,
            List<TextureSlot> textures,
            List<ModelAnimation> animations,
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

    private static final Map<Integer, UUID> ENTITY_ID_TO_UUID = new ConcurrentHashMap<>();
    private static final Map<String, PlayerLoadout> LOADOUT_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, Long> IN_FLIGHT_FETCHES = new ConcurrentHashMap<>();
    private static final Map<String, Identifier> REMOTE_TEXTURES = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> TEXTURE_IN_FLIGHT = new ConcurrentHashMap<>();

    private MultiplayerCosmeticSyncManager() {}

    public static void trackEntityUuid(int entityId, UUID uuid) {
        if (uuid != null) {
            ENTITY_ID_TO_UUID.put(entityId, uuid);
        }
    }

    public static UUID resolveEntityUuid(int entityId) {
        return ENTITY_ID_TO_UUID.get(entityId);
    }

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
        return getCosmeticTexture(itemId, 0, textureRelativeOrAbsUrl);
    }

    public static Identifier getCosmeticTexture(String itemId, int texIndex, String textureRelativeOrAbsUrl) {
        if (itemId == null || textureRelativeOrAbsUrl == null || textureRelativeOrAbsUrl.isBlank()) {
            return null;
        }
        String safeKey = itemId.toLowerCase().replaceAll("[^a-z0-9_/-]", "_") + "_t" + Math.max(0, texIndex);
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
                        Minecraft mc = Minecraft.getInstance();
                        if (mc == null) return;
                        mc.execute(() -> {
                            try (InputStream in = new ByteArrayInputStream(bytes)) {
                                NativeImage img = NativeImage.read(in);
                                Identifier texId = Identifier.fromNamespaceAndPath("emberclient", "mp_cosmetic/" + safeKey);
                                mc.getTextureManager().register(texId, new DynamicTexture(() -> "ember_mp_" + safeKey, img));
                                REMOTE_TEXTURES.put(safeKey, texId);
                            } catch (Exception ex) {
                                EmberClientMod.LOGGER.warn("Invalid remote cosmetic PNG for {}[{}]: {}", itemId, texIndex, ex.getMessage());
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
        if (lastTry != null && (now - lastTry) < 10_000L) return;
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

                    JavaModelGeometryParser.ParsedModel parsedModel = null;
                    if (obj.has("javaModels") && obj.get("javaModels").isJsonArray()) {
                        JsonArray models = obj.getAsJsonArray("javaModels");
                        if (!models.isEmpty() && models.get(0).isJsonObject()) {
                            JsonObject jm = models.get(0).getAsJsonObject();
                            int tw = getInt(jm, "textureWidth", 64);
                            int th = getInt(jm, "textureHeight", 64);
                            String content = getStr(jm, "content", "");
                            JavaModelGeometryParser.ParsedModel parsed = JavaModelGeometryParser.parse(content, tw, th);
                            if (!parsed.isEmpty()) parsedModel = parsed;
                        }
                    }

                    if ("cape".equals(category) && parsedModel == null && texUrl != null) {
                        hasStoreCape = true;
                        fetchRemoteCapeIntoCache(cleanUuid, baseUrl + texUrl);
                        continue;
                    }

                    List<TextureSlot> textureSlots = new ArrayList<>();
                    if (obj.has("textures") && obj.get("textures").isJsonArray()) {
                        JsonArray tArr = obj.getAsJsonArray("textures");
                        for (int i = 0; i < tArr.size(); i++) {
                            if (!tArr.get(i).isJsonObject()) continue;
                            JsonObject to = tArr.get(i).getAsJsonObject();
                            int idx = getInt(to, "index", i);
                            String tName = getStr(to, "name", "texture_" + idx + ".png");
                            String tUrl = getStr(to, "url", null);
                            int uvW = getInt(to, "uvWidth", getInt(to, "width", 0));
                            int uvH = getInt(to, "uvHeight", getInt(to, "height", 0));
                            if (tUrl != null && !tUrl.isBlank()) {
                                textureSlots.add(new TextureSlot(idx, tName, tUrl, uvW, uvH));
                                getCosmeticTexture(id, idx, tUrl);
                            }
                        }
                    }
                    if (textureSlots.isEmpty() && texUrl != null && !texUrl.isBlank()) {
                        int fallbackW = parsedModel != null ? parsedModel.textureWidth() : 64;
                        int fallbackH = parsedModel != null ? parsedModel.textureHeight() : 64;
                        textureSlots.add(new TextureSlot(0, "texture.png", texUrl, fallbackW, fallbackH));
                        getCosmeticTexture(id, 0, texUrl);
                    }

                    List<ModelAnimation> animations = parseAnimations(obj);

                    equippedList.add(new EquippedCosmeticRenderData(
                            id, name, category, previewColor, texUrl,
                            Collections.unmodifiableList(textureSlots),
                            Collections.unmodifiableList(animations),
                            tf, parsedModel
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

    private static List<ModelAnimation> parseAnimations(JsonObject itemObj) {
        if (itemObj == null || !itemObj.has("animations") || !itemObj.get("animations").isJsonArray()) {
            return List.of();
        }
        List<ModelAnimation> out = new ArrayList<>();
        for (JsonElement el : itemObj.getAsJsonArray("animations")) {
            if (!el.isJsonObject()) continue;
            JsonObject ao = el.getAsJsonObject();
            String name = getStr(ao, "name", "animation");
            float length = Math.max(0.05f, getFloat(ao, "length", 1.0f));
            String loop = getStr(ao, "loop", "loop").toLowerCase();
            List<BoneAnim> bones = new ArrayList<>();
            if (ao.has("bones") && ao.get("bones").isJsonArray()) {
                for (JsonElement bel : ao.getAsJsonArray("bones")) {
                    if (!bel.isJsonObject()) continue;
                    JsonObject bo = bel.getAsJsonObject();
                    String boneName = getStr(bo, "boneName", "");
                    if (boneName.isBlank()) continue;
                    List<AnimKeyframe> rot = parseKeyframeList(bo, "rotation");
                    List<AnimKeyframe> pos = parseKeyframeList(bo, "position");
                    List<AnimKeyframe> scl = parseKeyframeList(bo, "scale");
                    if (!rot.isEmpty() || !pos.isEmpty() || !scl.isEmpty()) {
                        bones.add(new BoneAnim(boneName, rot, pos, scl));
                    }
                }
            }
            if (!bones.isEmpty()) {
                out.add(new ModelAnimation(name, length, loop, Collections.unmodifiableList(bones)));
            }
        }
        return out;
    }

    private static List<AnimKeyframe> parseKeyframeList(JsonObject boneObj, String key) {
        if (!boneObj.has(key) || !boneObj.get(key).isJsonArray()) return List.of();
        List<AnimKeyframe> list = new ArrayList<>();
        for (JsonElement el : boneObj.getAsJsonArray(key)) {
            if (!el.isJsonObject()) continue;
            JsonObject ko = el.getAsJsonObject();
            float time = Math.max(0f, getFloat(ko, "time", 0f));
            String interp = getStr(ko, "interpolation", "linear").toLowerCase();
            float x = 0f, y = 0f, z = 0f;
            if (ko.has("value") && ko.get("value").isJsonArray()) {
                JsonArray va = ko.getAsJsonArray("value");
                if (va.size() >= 3) {
                    x = va.get(0).isJsonPrimitive() ? va.get(0).getAsFloat() : 0f;
                    y = va.get(1).isJsonPrimitive() ? va.get(1).getAsFloat() : 0f;
                    z = va.get(2).isJsonPrimitive() ? va.get(2).getAsFloat() : 0f;
                }
            }
            list.add(new AnimKeyframe(time, x, y, z, interp));
        }
        list.sort(Comparator.comparingDouble(AnimKeyframe::time));
        return Collections.unmodifiableList(list);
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

    private static int getInt(JsonObject obj, String key, int fallback) {
        if (obj == null || !obj.has(key)) return fallback;
        JsonElement el = obj.get(key);
        if (el == null || el.isJsonNull() || !el.isJsonPrimitive() || !el.getAsJsonPrimitive().isNumber()) return fallback;
        return el.getAsInt();
    }

    private static float getFloat(JsonObject obj, String key, float fallback) {
        if (obj == null || !obj.has(key)) return fallback;
        JsonElement el = obj.get(key);
        if (el == null || el.isJsonNull() || !el.isJsonPrimitive() || !el.getAsJsonPrimitive().isNumber()) return fallback;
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
