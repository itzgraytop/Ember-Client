package com.emberclient.mod.cosmetics;

import com.emberclient.mod.EmberClientMod;
import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

/**
 * Connects safely to the existing Ember Client cosmetics backend using the non-sensitive
 * launcher session context written to <profile>/config/ember-session.json.
 *
 * Security & honesty guarantees:
 * - Never embeds private API keys, payment secrets, or admin tokens in the JAR.
 * - Never reads or stores Microsoft/Minecraft passwords.
 * - Never falsely unlocks or marks unowned paid cosmetics as owned locally.
 * - Falls back cleanly to a clearly labeled Development Preview Catalog only when no
 *   backend URL is configured (local-only mode).
 */
public final class EmberCosmeticsService implements CosmeticsRepository {
    private static final Gson GSON = new Gson();
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(6))
            .build();

    private volatile ServiceState serviceState = ServiceState.LOADING;
    private volatile String statusMessage = "Connecting to Ember Cosmetics...";
    private volatile List<CosmeticItem> catalog = List.of();
    private volatile String backendUrl = "";
    private volatile String sessionUuid = "";
    private volatile String sessionUsername = "";
    private volatile String sessionToken = "";

    public EmberCosmeticsService() {
        loadSessionContext();
    }

    public String getBackendUrl() {
        return backendUrl;
    }

    public String getActivePlayerName() {
        if (!sessionUsername.isBlank()) return sessionUsername;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc != null && mc.getSession() != null && mc.getSession().getUsername() != null) {
            return mc.getSession().getUsername();
        }
        return "";
    }

    public String getActivePlayerUuid() {
        if (!sessionUuid.isBlank()) return sessionUuid;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc != null && mc.getSession() != null && mc.getSession().getUuidOrNull() != null) {
            return EmberCapeTextureCache.normalizeUuid(mc.getSession().getUuidOrNull().toString());
        }
        return "";
    }

    private void loadSessionContext() {
        Path sessionFile = FabricLoader.getInstance().getConfigDir().resolve("ember-session.json");
        if (!Files.exists(sessionFile)) {
            this.backendUrl = "";
            return;
        }
        try {
            JsonObject obj = GSON.fromJson(Files.readString(sessionFile, StandardCharsets.UTF_8), JsonObject.class);
            if (obj == null) return;
            this.backendUrl = getStr(obj, "capeBackendUrl", "").replaceAll("/+$", "");
            this.sessionUuid = EmberCapeTextureCache.normalizeUuid(getStr(obj, "playerUuid", ""));
            this.sessionUsername = getStr(obj, "playerName", "");
            this.sessionToken = getStr(obj, "sessionToken", "");
        } catch (Exception ex) {
            EmberClientMod.LOGGER.warn("Could not read ember-session.json: {}", ex.getMessage());
        }
    }

    @Override
    public ServiceState getServiceState() {
        return serviceState;
    }

    @Override
    public String getStatusMessage() {
        return statusMessage;
    }

    @Override
    public List<CosmeticItem> getCatalog() {
        return catalog;
    }

    @Override
    public CompletableFuture<Void> refreshAsync() {
        loadSessionContext();
        String playerUuid = getActivePlayerUuid();
        String url = this.backendUrl;

        if (playerUuid.isBlank()) {
            this.serviceState = ServiceState.SIGNED_OUT;
            this.statusMessage = "Signed out — launch with a Microsoft account in Ember Client to sync cosmetics.";
            this.catalog = buildDevPreviewCatalog();
            return CompletableFuture.completedFuture(null);
        }

        if (url.isBlank()) {
            this.serviceState = ServiceState.DEV_OFFLINE_CATALOG;
            this.statusMessage = "Development Preview Mode (no Ember backend URL configured). Paid items cannot be unlocked locally.";
            this.catalog = buildDevPreviewCatalog();
            return CompletableFuture.completedFuture(null);
        }

        this.serviceState = ServiceState.LOADING;
        this.statusMessage = "Syncing cosmetics from Ember backend...";

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(url + "/api/v1/store/state"))
                .timeout(Duration.ofSeconds(8))
                .header("Accept", "application/json")
                .GET()
                .build();

        return HTTP.sendAsync(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
                .thenAccept(response -> {
                    if (response.statusCode() < 200 || response.statusCode() >= 300) {
                        this.serviceState = ServiceState.OFFLINE_ERROR;
                        this.statusMessage = "Ember Cosmetics service returned HTTP " + response.statusCode() + ".";
                        return;
                    }
                    parseStoreState(response.body(), playerUuid);
                })
                .exceptionally(ex -> {
                    this.serviceState = ServiceState.OFFLINE_ERROR;
                    this.statusMessage = "Offline — could not reach Ember Cosmetics service. Check your connection and retry.";
                    EmberClientMod.LOGGER.warn("Ember Cosmetics refresh failed: {}", ex.getMessage());
                    return null;
                });
    }

    @Override
    public CompletableFuture<String> setEquippedAsync(CosmeticItem item, boolean equip) {
        if (item == null) {
            return CompletableFuture.completedFuture("No cosmetic selected.");
        }
        if (item.devPreviewOnly()) {
            return CompletableFuture.completedFuture("Development preview item — connect an Ember account & backend in the launcher to equip real cosmetics.");
        }
        if (!item.isOwnedOrEquipped()) {
            return CompletableFuture.completedFuture("You do not own this cosmetic. Acquire it in the Ember Client Launcher Store.");
        }
        String playerUuid = getActivePlayerUuid();
        String playerName = getActivePlayerName();
        if (playerUuid.isBlank() || backendUrl.isBlank()) {
            return CompletableFuture.completedFuture("Sign in and connect to Ember backend to change equipped cosmetics.");
        }

        JsonObject payload = new JsonObject();
        payload.addProperty("uuid", playerUuid);
        payload.addProperty("username", playerName.isBlank() ? playerUuid : playerName);
        payload.addProperty("category", item.category());
        if (equip) {
            payload.addProperty("itemId", item.id());
        } else {
            payload.add("itemId", null);
        }

        HttpRequest.Builder reqBuilder = HttpRequest.newBuilder()
                .uri(URI.create(backendUrl + "/api/v1/store/equip"))
                .timeout(Duration.ofSeconds(8))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json");
        if (sessionToken != null && !sessionToken.isBlank()) {
            reqBuilder.header("Authorization", "Bearer " + sessionToken);
        }
        HttpRequest request = reqBuilder
                .PUT(HttpRequest.BodyPublishers.ofString(GSON.toJson(payload), StandardCharsets.UTF_8))
                .build();

        return HTTP.sendAsync(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
                .thenCompose(response -> {
                    if (response.statusCode() < 200 || response.statusCode() >= 300) {
                        return CompletableFuture.completedFuture(
                                "Could not update equipped cosmetic (HTTP " + response.statusCode() + ")."
                        );
                    }
                    if ("cape".equalsIgnoreCase(item.category())) {
                        if (equip && item.textureDataUrl() != null) {
                            EmberCapeTextureCache.setPlayerCapeFromDataUrl(playerUuid, item.textureDataUrl());
                        } else if (!equip) {
                            EmberCapeTextureCache.clearPlayerCape(playerUuid);
                        }
                    }
                    MultiplayerCosmeticSyncManager.invalidatePlayer(playerUuid);
                    return refreshAsync().thenApply(v ->
                            equip ? "Equipped " + item.name() + "!" : "Unequipped " + item.name() + "."
                    );
                })
                .exceptionally(ex -> "Network error while updating cosmetic: " + ex.getMessage());
    }

    private void parseStoreState(String jsonBody, String playerUuid) {
        JsonObject root = GSON.fromJson(jsonBody, JsonObject.class);
        if (root == null) {
            this.serviceState = ServiceState.OFFLINE_ERROR;
            this.statusMessage = "Received invalid response from Ember Cosmetics service.";
            return;
        }

        Map<String, String> rarityLabels = new HashMap<>();
        Map<String, Integer> rarityColors = new HashMap<>();
        rarityLabels.put("common", "Common");
        rarityColors.put("common", 0xA1A1AA);
        rarityLabels.put("rare", "Rare");
        rarityColors.put("rare", 0x38BDF8);
        rarityLabels.put("epic", "Epic");
        rarityColors.put("epic", 0xC084FC);
        rarityLabels.put("legendary", "Legendary");
        rarityColors.put("legendary", 0xF59E0B);
        rarityLabels.put("founder", "Founder");
        rarityColors.put("founder", 0xEF4444);

        if (root.has("customRarities") && root.get("customRarities").isJsonArray()) {
            for (JsonElement el : root.getAsJsonArray("customRarities")) {
                if (!el.isJsonObject()) continue;
                JsonObject r = el.getAsJsonObject();
                String id = getStr(r, "id", "");
                if (!id.isEmpty()) {
                    rarityLabels.put(id, getStr(r, "label", id));
                    rarityColors.put(id, parseHexColor(getStr(r, "color", "#EF4444"), 0xEF4444));
                }
            }
        }

        Set<String> ownedIds = new HashSet<>();
        Set<String> equippedIds = new HashSet<>();
        boolean optedIn = true;

        if (root.has("inventories") && root.get("inventories").isJsonArray()) {
            for (JsonElement el : root.getAsJsonArray("inventories")) {
                if (!el.isJsonObject()) continue;
                JsonObject inv = el.getAsJsonObject();
                String invUuid = EmberCapeTextureCache.normalizeUuid(getStr(inv, "uuid", ""));
                if (!invUuid.equals(playerUuid)) continue;

                if (inv.has("optedIn") && inv.get("optedIn").isJsonPrimitive()) {
                    optedIn = inv.get("optedIn").getAsBoolean();
                }
                if (inv.has("ownedItemIds") && inv.get("ownedItemIds").isJsonArray()) {
                    for (JsonElement oid : inv.getAsJsonArray("ownedItemIds")) {
                        if (oid.isJsonPrimitive()) ownedIds.add(oid.getAsString());
                    }
                }
                if (inv.has("equipped") && inv.get("equipped").isJsonObject()) {
                    for (Map.Entry<String, JsonElement> eq : inv.getAsJsonObject("equipped").entrySet()) {
                        if (eq.getValue() != null && eq.getValue().isJsonPrimitive()) {
                            equippedIds.add(eq.getValue().getAsString());
                        }
                    }
                }
                break;
            }
        }

        List<CosmeticItem> parsed = new ArrayList<>();
        JsonArray itemsArr = root.has("items") && root.get("items").isJsonArray()
                ? root.getAsJsonArray("items")
                : new JsonArray();

        for (JsonElement el : itemsArr) {
            if (!el.isJsonObject()) continue;
            JsonObject obj = el.getAsJsonObject();
            boolean published = !obj.has("published") || obj.get("published").getAsBoolean();
            String id = getStr(obj, "id", "");
            if (id.isEmpty()) continue;

            boolean isOwned = ownedIds.contains(id);
            boolean isEquipped = optedIn && isOwned && equippedIds.contains(id);
            if (!published && !isOwned) continue;

            String category = getStr(obj, "category", "cape");
            String rarityId = getStr(obj, "rarity", "common");
            String textureUrl = getStr(obj, "textureDataUrl", null);
            String photoUrl = getStr(obj, "catalogPhotoDataUrl", null);

            CosmeticOwnershipStatus status;
            if (isEquipped) {
                status = CosmeticOwnershipStatus.EQUIPPED;
                if ("cape".equalsIgnoreCase(category) && textureUrl != null) {
                    EmberCapeTextureCache.setPlayerCapeFromDataUrl(playerUuid, textureUrl);
                }
            } else if (isOwned) {
                status = CosmeticOwnershipStatus.OWNED;
            } else if (published) {
                status = CosmeticOwnershipStatus.AVAILABLE;
            } else {
                status = CosmeticOwnershipStatus.UNAVAILABLE;
            }

            parsed.add(new CosmeticItem(
                    id,
                    getStr(obj, "name", "Unnamed Cosmetic"),
                    category,
                    rarityLabels.getOrDefault(rarityId, rarityId),
                    rarityColors.getOrDefault(rarityId, 0xA1A1AA),
                    getStr(obj, "description", ""),
                    obj.has("priceCents") && obj.get("priceCents").isJsonPrimitive()
                            ? Math.max(0, obj.get("priceCents").getAsInt())
                            : 0,
                    parseHexColor(getStr(obj, "previewColor", "#DC2626"), 0xDC2626),
                    textureUrl,
                    photoUrl,
                    status,
                    false
            ));
        }

        // Sort: Equipped -> Owned -> Available
        parsed.sort((a, b) -> Integer.compare(a.status().ordinal(), b.status().ordinal()));

        this.catalog = Collections.unmodifiableList(parsed);
        this.serviceState = ServiceState.CONNECTED;
        this.statusMessage = optedIn
                ? "Connected to Ember Cosmetics (" + ownedIds.size() + " owned)"
                : "Opted out of Ember Cosmetics (re-enable in Launcher Locker)";
    }

    private List<CosmeticItem> buildDevPreviewCatalog() {
        return List.of(
                new CosmeticItem(
                        "dev-crimson-cape",
                        "Crimson Ember Cape (Dev Preview)",
                        "cape",
                        "Founder",
                        0xEF4444,
                        "Development-only placeholder entry shown when no Ember backend URL is configured. Connect a backend to sync real cosmetics.",
                        399,
                        0xDC2626,
                        null,
                        null,
                        CosmeticOwnershipStatus.AVAILABLE,
                        true
                ),
                new CosmeticItem(
                        "dev-obsidian-wings",
                        "Obsidian Wings (Dev Preview)",
                        "wings",
                        "Epic",
                        0xC084FC,
                        "Development-only preview entry. Paid cosmetics are never unlocked locally.",
                        499,
                        0x991B1B,
                        null,
                        null,
                        CosmeticOwnershipStatus.AVAILABLE,
                        true
                )
        );
    }

    private static String getStr(JsonObject obj, String key, String fallback) {
        if (obj == null || !obj.has(key)) return fallback;
        JsonElement el = obj.get(key);
        if (el == null || el.isJsonNull() || !el.isJsonPrimitive()) return fallback;
        return el.getAsString();
    }

    private static int parseHexColor(String raw, int fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        try {
            String cleaned = raw.trim();
            if (cleaned.startsWith("#")) cleaned = cleaned.substring(1);
            return Integer.parseInt(cleaned, 16) & 0xFFFFFF;
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }
}
